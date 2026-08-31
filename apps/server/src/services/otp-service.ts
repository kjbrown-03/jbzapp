import {
  ERROR_CODES,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SECONDS,
} from '@jbzapp/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { generateOtp, hashOtp, safeEqual } from '../lib/crypto.js';
import { badRequest, tooMany } from '../lib/http.js';
import { getOtpSender, OtpDeliveryError } from '../otp/index.js';

/** Un code toutes les 60 s et 5 codes par heure et par numero. */
const RESEND_COOLDOWN_MS = 60_000;
const HOURLY_LIMIT = 5;

export interface OtpIssueResult {
  expiresAt: Date;
  channel: string;
  /** Renvoye au client uniquement si OTP_EXPOSE_CODE=true (dev). */
  devCode?: string;
}

export async function issueOtp(phone: string): Promise<OtpIssueResult> {
  const now = new Date();

  const recent = await prisma.otpCode.findMany({
    where: { phone, createdAt: { gt: new Date(now.getTime() - 3_600_000) } },
    orderBy: { createdAt: 'desc' },
  });

  const last = recent[0];
  if (last && now.getTime() - last.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    const wait = Math.ceil(
      (RESEND_COOLDOWN_MS - (now.getTime() - last.createdAt.getTime())) / 1000,
    );
    throw tooMany(
      ERROR_CODES.OTP_RATE_LIMITED,
      `Patiente ${wait} s avant de redemander un code.`,
    );
  }
  if (recent.length >= HOURLY_LIMIT) {
    throw tooMany(
      ERROR_CODES.OTP_RATE_LIMITED,
      'Trop de demandes pour ce numero. Reessaie dans une heure.',
    );
  }

  const code = generateOtp();
  const sender = getOtpSender();
  const expiresAt = new Date(now.getTime() + OTP_TTL_SECONDS * 1000);

  // Les codes precedents encore valides sont neutralises.
  await prisma.otpCode.updateMany({
    where: { phone, consumedAt: null },
    data: { consumedAt: now },
  });

  await prisma.otpCode.create({
    data: {
      phone,
      codeHash: hashOtp(code),
      channel: sender.name,
      expiresAt,
    },
  });

  try {
    await sender.send(phone, code);
  } catch (err) {
    if (err instanceof OtpDeliveryError) {
      throw badRequest(ERROR_CODES.OTP_DELIVERY_FAILED, err.message);
    }
    throw err;
  }

  return {
    expiresAt,
    channel: sender.name,
    ...(env.OTP_EXPOSE_CODE ? { devCode: code } : {}),
  };
}

/** Consomme le code. Leve une HttpError explicite en cas d'echec. */
export async function consumeOtp(phone: string, code: string): Promise<void> {
  const record = await prisma.otpCode.findFirst({
    where: { phone, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw badRequest(
      ERROR_CODES.OTP_NOT_FOUND,
      'Aucun code en attente pour ce numero. Redemande un code.',
    );
  }
  if (record.expiresAt < new Date()) {
    throw badRequest(ERROR_CODES.OTP_EXPIRED, 'Ce code a expire.');
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    });
    throw tooMany(
      ERROR_CODES.OTP_TOO_MANY_ATTEMPTS,
      'Trop de tentatives. Redemande un nouveau code.',
    );
  }

  if (!safeEqual(record.codeHash, hashOtp(code))) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    const left = OTP_MAX_ATTEMPTS - record.attempts - 1;
    throw badRequest(
      ERROR_CODES.OTP_INVALID,
      `Code incorrect. ${left} tentative${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''}.`,
    );
  }

  await prisma.otpCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });
}
