/**
 * A role-specific port (constitution Principle III): tell the photo service that a photo was shown
 * (Unsplash asks for this, FR-012). Fire-and-forget: it never throws, a failure is only counted
 * in the log.
 */
export abstract class ImageUseReporter {
  abstract report(reportUrl: string): Promise<void>;
}

/** Used when no real service is set up (a local or CI run): nothing leaves the system. */
export class NoopImageUseReporter extends ImageUseReporter {
  async report(): Promise<void> {
    // The fakes have no service to tell.
  }
}
