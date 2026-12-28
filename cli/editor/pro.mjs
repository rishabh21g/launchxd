// What belongs to LaunchXd Pro, and whether this person has it. There is nothing to buy yet: everyone does. Every Pro part
// asks here, so that this is the one place to change when there is.
export const PRO = ['watch'];

export const allowed = (feature) => PRO.includes(feature);
/** Throws words for the person when they do not have it. */
export function needPro(feature) {
  if (!allowed(feature)) throw new Error('This is a part of LaunchXd Pro.');
}
