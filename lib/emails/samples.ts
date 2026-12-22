import { site } from "../site";
import * as letters from "./letters";

/** Fictional people and links. Nothing here comes from the database. */
export function samples(images?: string) {
  const options = { images, contact: "hello@joincircles.vip" };
  const person = { fullName: "Rowan Example", role: "Creative or designer", city: "Delft", country: "Netherlands" };
  const vitals = {
    tasks: { backup: { done: "2027-01-04T02:07:00Z", attempts: 0 } },
    received: 6, waiting: 2, expiring: 1, overdue: 0, unsent: 0, undelivered: 0, emailed: 15, rejected: 0, turnedAway: {},
  };
  return {
    acceptance: letters.acceptance(person, site.launch, options),
    confirmation: letters.confirmation(person, options),
    access: letters.access({ ...person, link: site.url, code: "K7MPQ 4RXWT", until: "14 March 2027" }, options),
    "early-access": letters.access({ ...person, link: site.url, code: "K7MPQ 4RXWT", until: "14 January 2027", early: true }, options),
    invitation: letters.invitation({ ...person, link: site.url + "/invite/example", until: "14 March 2027" }, options),
    "early-invitation": letters.invitation({ ...person, link: site.url + "/invite/example", until: "14 January 2027", early: true }, options),
    "invitation-code": letters.invitationCode({ code: "482916", minutes: 15 }, options),
    welcome: letters.welcome({ ...person, number: "000042", link: site.url }, options),
    "new-password": letters.newPassword({ link: site.url, minutes: 60 }, options),
    "password-changed": letters.passwordChanged(options),
    announcement: letters.announcement({ title: "A first evening together", body: "On Thursday 21 January we’re meeting in Amsterdam.\n\nThe details are in Gatherings. Come as you are.", link: site.url }, options),
    updates: letters.updates({ firstName: "Rowan", waiting: 3, link: site.url }, options),
    notification: letters.notification(person, { images }),
    alert: letters.alert("backup", { images }),
    summary: letters.summary(vitals, [], { images }),
  };
}
