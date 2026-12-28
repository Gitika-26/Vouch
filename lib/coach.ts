/** Ids of the Voice Agent built on the Sarvam dashboard, or null if not set up. */
export function coachConfig() {
  const org_id = process.env.SARVAM_ORG_ID;
  const workspace_id = process.env.SARVAM_WORKSPACE_ID;
  const app_id = process.env.SARVAM_APP_ID;
  return org_id && workspace_id && app_id ? { org_id, workspace_id, app_id } : null;
}
