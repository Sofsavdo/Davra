/** Age groups asked at onboarding (TZ 7.2). Users under 13 may not use the platform. */
export const AGE_GROUPS = ['13_15', '16_17', '18_plus'] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export function isMinor(ageGroup: AgeGroup): boolean {
  return ageGroup !== '18_plus';
}
