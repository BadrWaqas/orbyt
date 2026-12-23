// The browser's own position, asked for only when the visitor presses the button. It stays in
// this page's memory: it is not stored, not sent, and never written to the address.

export interface DevicePosition {
  lat: number;
  lon: number;
  accuracyKm: number;
}

export type LocateFailure = "unsupported" | "refused" | "unavailable" | "timeout";

export const LOCATE_FAILURE: Record<LocateFailure, string> = {
  unsupported: "This browser cannot share a location. Type a town instead.",
  refused: "Location is switched off for this site. Type a town instead, or allow location in your browser's site settings and press the button again.",
  unavailable: "Your device could not find its location. Type a town instead.",
  timeout: "Your device took too long to find its location. Try again, or type a town.",
};

export function locate(): Promise<DevicePosition> {
  return new Promise((resolve, reject: (why: LocateFailure) => void) => {
    if (!window.isSecureContext || !navigator.geolocation) {
      reject("unsupported");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude, accuracyKm: coords.accuracy / 1000 }),
      (error) =>
        reject(error.code === error.PERMISSION_DENIED ? "refused" : error.code === error.TIMEOUT ? "timeout" : "unavailable"),
      // A rough position is all a 25 km circle needs, and it is quicker and more private.
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 },
    );
  });
}
