import { ACCESS_TOKEN_HEADER, UpdateProfileRequest } from '@echo-lingo/contracts';

import { ZodBodyPipe } from '../common/zod-body.pipe';

/**
 * PATCH /users/me body: any subset of the editable fields (contracts UpdateProfileRequest).
 * Unknown keys — `nativeLanguage`, `onboardingCompleted`, `id`… — are refused (400).
 */
export const updateProfilePipe = new ZodBodyPipe(UpdateProfileRequest);
export { ACCESS_TOKEN_HEADER, UpdateProfileRequest };
