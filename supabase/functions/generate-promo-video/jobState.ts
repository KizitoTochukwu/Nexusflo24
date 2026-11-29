export type VideoLock = { at: number; by: string; video_id?: string; request_id: string };

// Never expire a known rendering job: it must be checked before admitting another submission.
export function canExpireLock(lock: VideoLock, now: number): boolean {
  return !lock.video_id && now - lock.at >= 10 * 60 * 1000;
}

export function ownsJobLock(lock: VideoLock | null, videoId: string): boolean {
  return lock?.video_id === videoId;
}

export function isVideoFilename(name: string): boolean {
  return /^[\w-]{1,128}\.mp4$/.test(name);
}