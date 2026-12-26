const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The film's build number once no more builds come: it has to reach `least`, then stay the same for longer than the watcher waits.
 * macOS also tells a new watcher about files written just before it started, so the first count after a start can still go up by itself.
 */
export async function settled(state, least = 0) {
  const id = async () => (await state()).build.id;
  let now = await id();
  for (let i = 0; i < 500 && now < least; i++) {
    await wait(10);
    now = await id();
  }
  for (let was = null; was !== now; now = await id()) {
    was = now;
    await wait(400);
  }
  return now;
}
