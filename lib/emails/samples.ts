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
    access: letters.access({ ...person, link: site.url, code: "4821 7093", until: "14 March 2027" }, options),
    "new-password": letters.newPassword({ link: site.url, minutes: 30 }, options),
    notification: letters.notification(person, { images }),
    alert: letters.alert("backup", { images }),
    summary: letters.summary(vitals, [], { images }),
  };
}
