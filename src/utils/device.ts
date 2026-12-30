import type { DeviceType } from '../types/transfer';

export interface LocalDeviceProfile {
  name: string;
  deviceType: DeviceType;
  platform: string;
}

export function detectLocalDevice(): LocalDeviceProfile {
  if (typeof navigator === 'undefined') {
    return { name: 'Browser Device', deviceType: 'desktop', platform: 'Web' };
  }

  const ua = navigator.userAgent;
  let os = 'Device';
  let deviceType: DeviceType = 'desktop';

  if (/iPhone/i.test(ua)) {
    os = 'iPhone';
    deviceType = 'mobile';
  } else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    os = 'iPad';
    deviceType = 'tablet';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    deviceType = /Mobile/i.test(ua) ? 'mobile' : 'tablet';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows PC';
    deviceType = 'desktop';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os = 'Mac';
    deviceType = 'desktop';
  } else if (/CrOS/i.test(ua)) {
    os = 'Chromebook';
    deviceType = 'desktop';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux PC';
    deviceType = 'desktop';
  }

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const savedName = (() => {
    try {
      return localStorage.getItem('ultrasend-device-name')?.trim();
    } catch {
      return null;
    }
  })();

  return {
    name: savedName || `${os} · ${browser}`,
    deviceType,
    platform: `${os} (${browser})`,
  };
}

export function saveDeviceName(name: string): void {
  try {
    localStorage.setItem('ultrasend-device-name', name.trim().slice(0, 48));
  } catch {
    // ignore storage errors
  }
}
