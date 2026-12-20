export type DeviceBrand = 'samsung' | 'pixel' | 'xiaomi' | 'oneplus_oppo' | 'generic';

export interface DeviceInstallGuide {
  brand: DeviceBrand;
  label: string;
  steps: string[];
  tip: string;
}

export interface TroubleshootingItem {
  id: string;
  title: string;
  symptoms: string;
  fix: string[];
}

export function isAndroidDevice(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /Android/i.test(ua);
}

export function isMobileDevice(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export function detectDeviceBrand(userAgent?: string): DeviceBrand {
  const ua = (userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();
  if (/samsung|sm-[a-z0-9]+|gt-[a-z0-9]+/.test(ua)) return 'samsung';
  if (/pixel/.test(ua)) return 'pixel';
  if (/xiaomi|redmi|poco|miui/.test(ua)) return 'xiaomi';
  if (/oneplus|oppo|realme|coloros|oxygenos/.test(ua)) return 'oneplus_oppo';
  return 'generic';
}

export const DEVICE_INSTRUCTIONS: Record<DeviceBrand, DeviceInstallGuide> = {
  samsung: {
    brand: 'samsung',
    label: 'Samsung Galaxy (One UI)',
    steps: [
      'Open the downloaded .apk file from your browser Downloads or My Files.',
      'If prompted, tap Settings and toggle "Allow from this source" on.',
      'If One UI Auto Blocker stops the install, go to Settings > Security and privacy > Auto Blocker and turn it off temporarily.',
      'Return to the prompt and tap Install.',
    ],
    tip: 'You can re-enable Auto Blocker immediately after installation completes.',
  },
  pixel: {
    brand: 'pixel',
    label: 'Google Pixel (Stock Android)',
    steps: [
      'Tap the completed APK notification or open the Files app > Downloads.',
      'When asked about unknown apps, tap Settings.',
      'Enable "Allow from this source" for your browser or Files app.',
      'Tap Back, then select Install to verify and launch.',
    ],
    tip: 'Compare the SHA-256 checksum on the app detail page before installing critical updates.',
  },
  xiaomi: {
    brand: 'xiaomi',
    label: 'Xiaomi / Redmi / POCO (MIUI / HyperOS)',
    steps: [
      'Open the downloaded APK from File Manager or your browser.',
      'Tap Settings and enable "Allow from this source".',
      'Acknowledge the 10-second security notice countdown and tap OK.',
      'Tap Install and wait for the system package scan to finish.',
    ],
    tip: 'Ensure MIUI Optimization is left enabled unless you are installing split bundles.',
  },
  oneplus_oppo: {
    brand: 'oneplus_oppo',
    label: 'OnePlus / OPPO / realme',
    steps: [
      'Open the downloaded APK from My Files or Chrome Downloads.',
      'Tap Settings when prompted about unknown sources.',
      'Switch on "Allow from this source" for that app.',
      'Return to the installer and tap Install.',
    ],
    tip: 'Some OxygenOS/ColorOS builds ask you to verify your lock-screen PIN first.',
  },
  generic: {
    brand: 'generic',
    label: 'Other Android Devices',
    steps: [
      'Download the APK and open it from your notification shade or Downloads folder.',
      'Grant "Install unknown apps" permission when Android requests it.',
      'Confirm the app name and version shown in the system installer.',
      'Tap Install, then Open once finished.',
    ],
    tip: 'Always download directly from this hub to ensure the SHA-256 signature matches.',
  },
};

export const TROUBLESHOOTING_GUIDES: TroubleshootingItem[] = [
  {
    id: 'unknown_sources',
    title: 'Unknown sources blocked',
    symptoms: 'Message saying your phone is not allowed to install unknown apps from this source.',
    fix: [
      'Open Settings > Apps > Special app access > Install unknown apps.',
      'Select your browser (Chrome, Firefox, Edge) or Files app.',
      'Toggle "Allow from this source" on and retry opening the APK.',
    ],
  },
  {
    id: 'play_protect',
    title: 'Play Protect warning',
    symptoms: 'Google Play Protect flags an unrecognized or newly signed release.',
    fix: [
      'Verify the SHA-256 digest matches the AppDrop release page.',
      'Tap "More details" on the Play Protect dialog.',
      'Choose "Install anyway" only if the checksum matches the published hash.',
    ],
  },
  {
    id: 'cant_open_file',
    title: "Can't open file",
    symptoms: 'Tapping the APK does nothing or shows no compatible app.',
    fix: [
      'Open your built-in Files or My Files app instead of the browser popup.',
      'Navigate to Downloads and tap the .apk file directly.',
      'Confirm the file extension is .apk and not .apk.zip or .bin.',
    ],
  },
  {
    id: 'parse_error',
    title: 'There was a problem parsing the package',
    symptoms: 'Android installer rejects the APK immediately during inspection.',
    fix: [
      'Re-download the APK to rule out an interrupted or partial file.',
      'Confirm your Android version meets the app minimum requirement.',
      'Check available free storage (at least 2× the APK size is recommended).',
    ],
  },
  {
    id: 'app_conflict',
    title: 'App not installed (package conflicts)',
    symptoms: 'Installer says an existing package conflicts with the new signature.',
    fix: [
      'Uninstall any previously installed copy signed with a different key.',
      'Back up local app data before removing the old version.',
      'Re-run the new APK installer from Downloads.',
    ],
  },
  {
    id: 'storage_full',
    title: 'Insufficient storage space',
    symptoms: 'Install fails halfway or reports low storage.',
    fix: [
      'Free up at least 2–3× the APK size so Android can extract native libraries.',
      'Clear old APK installers from your Downloads folder after updating.',
    ],
  },
  {
    id: 'download_corrupt',
    title: 'Download failed or checksum mismatch',
    symptoms: 'Verification alert or incomplete download size.',
    fix: [
      'Retry on a stable Wi-Fi connection.',
      'Delete the partial file from Downloads before downloading again.',
      'Compare the downloaded file SHA-256 against the detail page hash.',
    ],
  },
];

export function diagnoseInstallIssue(query: string): TroubleshootingItem[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return TROUBLESHOOTING_GUIDES;
  return TROUBLESHOOTING_GUIDES.filter(
    (item) =>
      item.title.toLowerCase().includes(q) ||
      item.symptoms.toLowerCase().includes(q) ||
      item.fix.some((step) => step.toLowerCase().includes(q)) ||
      item.id.includes(q)
  );
}
