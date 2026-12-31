import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNative } from './platform';

const run = (fn) => {
  if (isNative()) fn().catch(() => {});
};

export const haptic = {
  tap: () => run(() => Haptics.impact({ style: ImpactStyle.Light })),
  success: () => run(() => Haptics.notification({ type: NotificationType.Success })),
  warning: () => run(() => Haptics.notification({ type: NotificationType.Warning })),
};
