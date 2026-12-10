/**
 * Build 139 (owner, 10 Dec): the welcome screen (app/(auth)/onboarding.tsx) is not shown at
 * launch. A device with no identity gets its silent guest account in app/index.tsx and goes
 * straight to Studio. The screen and its strings stay in the code; setting this to false
 * brings the old launch back exactly as it was.
 */
export const SKIP_WELCOME = true;
