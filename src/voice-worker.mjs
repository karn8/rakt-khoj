import { languageById } from './voice-languages.mjs';
import { loadVoice } from './voice-engine.mjs';

let active;
let current;
let queue = Promise.resolve();

function warm({ id, language }) {
  const code = languageById[language].model;
  if (active?.code !== code) {
    const previous = active;
    previous?.controller.abort();
    current?.controller.abort();
    if (previous) Promise.allSettled([previous.promise, queue]).then(([old]) => {
      if (old.status === 'fulfilled') return old.value.engine.dispose();
    }).catch(() => {});
    const entry = { code, controller: new AbortController(), id };
    active = entry;
    entry.promise = loadVoice(language, entry.controller.signal, progress => {
      self.postMessage({ type: 'progress', id: entry.id, progress });
    }).catch(error => {
      if (active === entry) active = null;
      throw error;
    });
  }
  const entry = active;
  entry.id = id;
  entry.promise.then(({ cached }) => self.postMessage({ type: 'ready', id, cached }))
    .catch(error => self.postMessage({ type: 'error', id, error: error.message }));
}

function play({ id, text, language }) {
  current?.controller.abort();
  const job = { id, controller: new AbortController() };
  current = job;
  const { signal } = job.controller;
  const entry = active;
  queue = queue.catch(() => {}).then(async () => {
    const { engine } = await entry.promise;
    signal.throwIfAborted();
    const code = languageById[language].model;
    // Produce the whole reply before playing it so slow inference cannot interrupt speech.
    const wav = await engine.speak(text, { lang: code, tier: 'neural', signal, maxClauseChars: 220 });
    signal.throwIfAborted();
    self.postMessage({ type: 'audio', id, wav }, [wav]);
  }).catch(error => {
    if (!signal.aborted) self.postMessage({ type: 'error', id, error: error.message });
  });
}

self.onmessage = ({ data }) => {
  if (data.type === 'warm') warm(data);
  if (data.type === 'speak') play(data);
  if (data.type === 'stop' && data.id === current?.id) current.controller.abort();
};
