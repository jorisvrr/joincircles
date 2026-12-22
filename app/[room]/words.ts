/** What the audit logs record, in words. Anything new still shows under its own name. */
export const actions: Record<string, string> = {
  /* The review room itself (intake.audit) */
  "session.started": "Signed in",
  "authenticator.added": "Authenticator added",
  "signin.refused": "Sign-in refused",
  "signin.limited": "Too many attempts, blocked",
  "code.refused": "Wrong one-time code",
  "access.denied": "Access denied",
  "application.opened": "Opened an application",
  "application.reviewed": "Reviewed an application",
  "application.deleted": "Deleted an application",
  "applications.exported": "Exported a CSV",
  "applications.expired": "Deleted after 12 months",
  "email.requested": "Sent an email again",
};
/* What staff did on the platform (admin.actions) */
export const staffActions: Record<string, string> = {
  "room.opened": "Opened the review room",
  "member.created": "Created an account",
  "member.suspend": "Suspended a member",
  "member.reinstate": "Reinstated a member",
  "member.revoke": "Ended a membership",
  "member.described": "Changed a member’s group",
  "role.changed": "Changed a role",
  "code.issued": "Made an invitation code",
  "code.withdrawn": "Withdrew an invitation code",
  "report.reviewing": "Took up a report",
  "report.actioned": "Acted on a report",
  "report.dismissed": "Dismissed a report",
  "content.removed": "Removed reported content",
  "gathering.cancelled": "Cancelled a gathering",
  "setting.changed": "Changed a setting",
  "announcement.published": "Published an announcement",
  "announcement.withdrawn": "Withdrew an announcement",
  "feedback.updated": "Updated feedback",
  "concierge.replied": "Replied as concierge",
  "concierge.proposed": "Proposed an arrangement",
  "concierge.withdrawn": "Withdrew a proposal",
};
/* Members' own sign-ins (admin.auth_events) */
export const signins: Record<string, string> = {
  signin: "Signed in",
  "signin.refused": "Sign-in refused",
  "signin.limited": "Too many attempts, blocked",
  "code.refused": "Invitation code refused",
  "code.used": "Invitation code used",
  "password.requested": "Asked for a new password",
  "password.changed": "Changed their password",
  "signout.everywhere": "Signed out everywhere",
  "data.exported": "Downloaded their data",
  "account.deleted": "Deleted their account",
};
