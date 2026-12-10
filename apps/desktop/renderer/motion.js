// Curves have zero velocity at both ends, including the seam between loops.
function easeBetween(value, start, end) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function gesture(value, start, rise, hold, end) {
  return easeBetween(value, start, rise) * (1 - easeBetween(value, hold, end));
}

function walkingPose(seconds, delay = 0) {
  const local = Math.max(0, seconds - delay);
  const leg = Math.floor(local / 5.8);
  const t = local % 5.8;
  const direction = leg % 2 ? -1 : 1;
  const travel = easeBetween(t, 0, 5);
  const distance = 260 * travel;
  // Four complete steps per crossing. Foot phase follows the ground, even near a stop.
  const steps = distance / 65;
  const speed = gesture(t, 0, .95, 4.05, 5);
  const turn = easeBetween(t, 5.07, 5.72);
  return {
    position: direction > 0 ? distance : 260 - distance,
    direction, turn, speed, steps,
  };
}

window.petMotion = {easeBetween, gesture, walkingPose};
