import { DeleteAccountRequest } from '@echo-lingo/contracts';

import { ZodBodyPipe } from '../common/zod-body.pipe';

/** `DELETE /users/me` body: exactly one of `password` or `confirmEmail` (contracts DeleteAccountRequest). */
export const deleteAccountPipe = new ZodBodyPipe(DeleteAccountRequest);

export { DeleteAccountRequest };
