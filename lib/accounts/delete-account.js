import { Generation } from "../models/Generation";
import { UserProfile } from "../models/UserProfile";
import { getActiveJobSessionIds, removeFinishedTranscribeJobsForSession } from "../ai/transcribe-store";
import { getActiveRenderSessionIds, removeRenderJobsForSessions } from "../render/store";
import { getActiveYoutubeAudioSessionIds, removeFinishedYoutubeJobsForSession } from "../youtube-audio/job-store";
import { removeSessionAssets } from "../files";
import { deleteSessionR2Assets } from "../r2/session-asset-lifecycle";
import { deleteGenerationAudioObject } from "../r2/audio-r2-lifecycle";
import { AccountAccessError } from "./profiles";
import { finalizeAccountDeletion } from "./jwt-sessions";
import { activeAccountRequestCount, blockAccountRequests } from "./request-context";

export async function deleteAccount(principal) {
  const userId = principal.userId;
  const scope = principal.storageScope;
  blockAccountRequests(userId);
  await UserProfile.updateOne({ _id: userId, status: "active" }, { $set: {
    status: "deleting", deletionRequestedAt: new Date(),
  } });
  await Generation.updateMany({ ownerUserId: userId }, { $set: {
    visibility: "private", public: false, saved: false, deletedAt: new Date(), deleteRequestedAt: new Date(),
  } });
  // Tombstone first: no new account requests may enter while cleanup is retried.
  if (activeAccountRequestCount(userId) > 0 || [
    ...getActiveJobSessionIds(), ...getActiveRenderSessionIds(), ...getActiveYoutubeAudioSessionIds(),
  ].includes(scope)) {
    throw new AccountAccessError("account_busy", "Account deletion is pending. Wait for current work to finish, then retry deletion.", 409);
  }
  const lessons = await Generation.find({ ownerUserId: userId }).lean();
  for (const generation of lessons) {
    const result = await deleteGenerationAudioObject({ generation });
    if (!result.ok) throw new AccountAccessError("cleanup_pending", "Audio cleanup is pending. Retry account deletion.", 503);
  }
  const assets = await deleteSessionR2Assets(scope);
  if (!assets.ok) throw new AccountAccessError("cleanup_pending", "Upload cleanup is pending. Retry account deletion.", 503);
  await removeSessionAssets(scope);
  removeFinishedTranscribeJobsForSession(scope);
  removeRenderJobsForSessions([scope]);
  await removeFinishedYoutubeJobsForSession(scope);
  await Generation.updateMany({ ownerUserId: userId }, { $set: { snapshot: {}, title: "Deleted account lesson" } });
  await finalizeAccountDeletion(userId);
}
