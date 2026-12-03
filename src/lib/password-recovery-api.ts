import { apiRequest } from './api';

export interface RequestPasswordRecoveryDto {
  identifier: string;
}

export interface PasswordRecoveryAcceptedResponseDto {
  message: string;
}

export interface ResetPasswordDto {
  token: string;
  newPassword: string;
  confirmNewPassword: string;
}

export function requestPasswordRecovery(input: RequestPasswordRecoveryDto) {
  return apiRequest<PasswordRecoveryAcceptedResponseDto>(
    '/auth/password-recovery',
    { method: 'POST', body: JSON.stringify(input) },
    false,
  );
}

export function resetPassword(input: ResetPasswordDto) {
  return apiRequest<void>('/auth/password-recovery/reset', {
    method: 'POST',
    body: JSON.stringify(input),
  }, false);
}
