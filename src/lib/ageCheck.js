import { isNative } from './platform';

export const MINIMUM_AGE = 13;
export const AGE_BLOCKED_MESSAGE = `You need to be ${MINIMUM_AGE} or older to create an Aridia account.`;

let cached = null;

export function isBelowMinimumAge(result) {
  if (result?.status !== 'SHARED' || !result.ageRange) return false;
  const { lowerBound, upperBound } = result.ageRange;
  if (typeof upperBound === 'number') return upperBound < MINIMUM_AGE;
  return lowerBound == null;
}

/**
 * Asks the OS for an age range only where regulation requires it.
 * iOS uses Declared Age Range. Android uses Play Age Signals through the same plugin.
 * The result stays in memory and is never sent anywhere.
 * Resolves to true when account creation is allowed.
 */
export async function canCreateAccount(plugin) {
  if (!plugin && !isNative()) return true;
  if (cached !== null) return cached;
  try {
    const AgeSignals = plugin || (await import('@capawesome/capacitor-age-signals')).AgeSignals;
    const { ageAssuranceRequired } = await AgeSignals.getRegulatoryRequirements();
    if (!ageAssuranceRequired) {
      cached = true;
      return true;
    }
    const result = await AgeSignals.requestAgeRange({ ageGates: [13, 16, 18] });
    const allowed = !isBelowMinimumAge(result);
    if (result?.status === 'SHARED') cached = allowed;
    return allowed;
  } catch {
    // Unsupported OS version or a temporary failure. Try again next time.
    return true;
  }
}

export function resetAgeCheck() {
  cached = null;
}
