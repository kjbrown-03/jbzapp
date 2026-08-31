/** Indicatifs proposes a la saisie ; le serveur accepte aussi le format +... */
export interface Region {
  code: string;
  dial: string;
  label: string;
}

export const REGIONS: Region[] = [
  { code: 'CI', dial: '+225', label: "Cote d'Ivoire" },
  { code: 'FR', dial: '+33', label: 'France' },
  { code: 'BE', dial: '+32', label: 'Belgique' },
  { code: 'CH', dial: '+41', label: 'Suisse' },
  { code: 'CA', dial: '+1', label: 'Canada' },
  { code: 'SN', dial: '+221', label: 'Senegal' },
  { code: 'ML', dial: '+223', label: 'Mali' },
  { code: 'BF', dial: '+226', label: 'Burkina Faso' },
  { code: 'CM', dial: '+237', label: 'Cameroun' },
  { code: 'MA', dial: '+212', label: 'Maroc' },
  { code: 'US', dial: '+1', label: 'Etats-Unis' },
  { code: 'GB', dial: '+44', label: 'Royaume-Uni' },
];

export const DEFAULT_REGION = 'CI';

export const dialOf = (code: string) =>
  REGIONS.find((r) => r.code === code)?.dial ?? '';
