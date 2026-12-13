export function canSubmitWithoutEmailVerification(
  emailDeliveryConfigured: boolean,
  allowUnverifiedRegistration: boolean,
) {
  return !emailDeliveryConfigured && allowUnverifiedRegistration
}
