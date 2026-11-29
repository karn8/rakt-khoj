import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, CalendarDays, Check, ChevronDown, CircleAlert, Clock3, Droplet,
  Info, Languages, LoaderCircle, MapPin, Phone, RotateCcw, Search, Volume2, VolumeX,
} from 'lucide-react';
import '@fontsource-variable/inter-tight';
import './styles.css';
import { bloodLabel, confirmationCue, dateRange, formatDate, freshness, locationLabel, normalizeVoiceText, readRequest, readResults, retryReply, speechLocale } from './replies.mjs';
import { languageById, localCommand, regional, voiceLanguages } from './voice-languages.mjs';
import { createVoicePlayer } from './ninada-player.mjs';

const voicePreference = 'rakt-khoj.voice-language';
function savedLanguage() {
  try {
    const id = localStorage.getItem(voicePreference);
    return Object.hasOwn(languageById, id) ? id : null;
  } catch { return null; }
}

function VoicePicker({ open, current, choose, dismiss }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  return <dialog ref={dialog} className="voice-picker" aria-labelledby="voice-title"
    onCancel={event => { event.preventDefault(); if (current) dismiss(); }}>
    <h2 id="voice-title">Choose a language for replies</h2>
    <p className="muted">The app saves the voice on this device after a one-time download of 23–29 MB.</p>
    <div className="voice-grid">
      {voiceLanguages.map(option => <button type="button" className="voice-option" key={option.id}
        aria-pressed={current === option.id} onClick={() => choose(option.id)}>
        <span lang={speechLocale(option.id)}>{option.label}</span>
        {option.name !== option.label && <small>{option.name}</small>}
      </button>)}
    </div>
    {current && <button type="button" className="secondary" onClick={dismiss}>Back to search</button>}
  </dialog>;
}

function VoiceDownload({ open, language, progress, dismiss }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);
  const complete = progress.stage === 'prepare';
  const fraction = !complete && progress.total ? Math.min(progress.loaded / progress.total, 1) : null;
  const megabytes = (progress.loaded || 0) / (1024 * 1024);
  return <dialog ref={dialog} className="voice-picker download-dialog" aria-labelledby="download-title"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <h2 id="download-title">Preparing {languageById[language].name} audio</h2>
    <p className="muted">You can search while the voice downloads.</p>
    <div className="download-progress">
      <p>{complete ? 'Preparing the voice model…' : megabytes ? `${megabytes.toFixed(1)} MB downloaded` : 'Connecting to the download…'}
        {fraction !== null && <strong> {Math.round(fraction * 100)}%</strong>}</p>
      <progress aria-label="Voice model download" max="1" value={complete ? 1 : fraction ?? undefined} />
    </div>
    <button className="secondary" type="button" onClick={dismiss}>Continue to search</button>
  </dialog>;
}

const portal = 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/stockAvailability.cnt';
const official = {
  stock: portal,
  directory: 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt',
  camps: 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/campSchedule.cnt',
};
const tasks = { stock: 'Blood stock', directory: 'Blood centre contacts', camps: 'Donation camps' };
const examples = [
  'Find two units of O positive packed red blood cells in Chandigarh.',
  'Show government centres only.',
  'Actually, search for B negative instead.',
];
const demoUtterances = [
  'I need two units of O positive blood in Chandigarh.',
  examples[1],
  examples[2],
  'The request says packed red blood cells.',
  'Find blood centre contacts in Chandigarh.',
  'Find blood donation camps in Chandigarh this week.',
];
const formatTime = value => new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
}).format(new Date(value));

async function post(path, data) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(32000),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'The request failed. Please try again.');
  return payload;
}

function RequestCard({ plan, missing, demo, busy, search, replay }) {
  const location = locationLabel(plan);
  const stock = !plan || plan.task === 'stock';
  const fields = stock ? [
    ['Location', location],
    ['Component', plan?.component], ['Units', plan?.units],
    ['Centre type', plan && (plan.governmentOnly ? 'Government only' : 'All types')],
  ] : [
    ['Search', tasks[plan.task]], ['Location', location],
    ...(plan.task === 'camps' ? [['Dates', dateRange(plan)]] : []),
  ];
  const ready = plan && !missing.length;

  return <section className="panel request" aria-labelledby="request-title" aria-busy={busy === 'search'}>
    <div className="section-title">
      <h2 id="request-title" tabIndex={-1}>Review your request</h2>
      {plan && <button className="icon-button" type="button" aria-label="Read request aloud" title="Read request aloud" onClick={replay}>
        <Volume2 size={18} aria-hidden="true" />
      </button>}
    </div>
    <p className="request-state" role="status">{ready ? <><Check size={16} aria-hidden="true" /> Ready to search</>
      : plan ? 'Answer the question to complete the request.' : 'Your search details will appear here as you speak.'}</p>
    {stock && <div className="request-group">
      <div className="group-mark">{plan?.group ? bloodLabel(plan.group) : <Droplet size={23} strokeWidth={1.65} aria-hidden="true" />}</div>
      <div><strong>Blood group</strong>{!plan?.group && <span className="small muted">Not provided yet</span>}</div>
    </div>}
    <dl className="facts">
      {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={value ? undefined : 'muted'}>{value || '—'}</dd></div>)}
    </dl>
    {ready && stock && !plan.units && <p className="small muted">No quantity specified. Results will show the reported stock for this group.</p>}
    <div className="request-actions">
      <button className="primary" type="button" disabled={!ready || !!busy} onClick={search}>
        {busy === 'search' ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />}
        {busy === 'search' ? 'Searching…' : demo ? 'Confirm & search demo' : 'Confirm & search'}
      </button>
    </div>
  </section>;
}

function CentreCard({ centre, demo, units }) {
  const stock = centre.stock === null ? 'Stock unknown' : centre.stock === 0 ? 'No stock reported' : null;
  const warnings = centre.warnings.filter(warning => !['Update time is missing or invalid.', 'Stock report is more than 24 hours old.'].includes(warning));
  return <article className="centre">
    <div className="centre-main">
      <p className="small muted category">{centre.category}</p>
      <h3>{centre.name}</h3>
      <p className="address"><MapPin size={16} aria-hidden="true" />{centre.address}</p>
      <p className="stamp"><Clock3 size={16} aria-hidden="true" />{centre.updatedAt ? `${formatTime(centre.updatedAt)} IST · ${freshness[centre.freshness]}` : 'Report time unavailable'}</p>
      {warnings.length > 0 && <ul className="issues">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
    </div>
    <div className="centre-stock">
      {stock ? <strong>{stock}</strong> : <span className="stock-count"><strong>{centre.stock}</strong> reported {centre.stock === 1 ? 'unit' : 'units'}</span>}
      {centre.stock > 0 && units && centre.stock < units && <p className="small muted">Below the requested quantity</p>}
      {!demo && centre.phone && !centre.suspicious && <a className="call" href={'tel:' + centre.phone.replace(/[^\d+]/g, '')} aria-label={`Call ${centre.name} at ${centre.phone}`}>
        <Phone size={16} aria-hidden="true" /><span>{centre.phone}</span>
      </a>}
    </div>
  </article>;
}

function DiscoveryCard({ centre, plan, demo }) {
  return <article className="centre">
    <div className="centre-heading"><h3>{centre.name}</h3></div>
    {plan.task === 'camps' ? <>
      <p className="stamp"><CalendarDays size={16} aria-hidden="true" />{formatDate(centre.date)}{centre.time && ` · ${centre.time} IST`}</p>
      {centre.venue && <p className="address"><MapPin size={16} aria-hidden="true" />{centre.venue}</p>}
      {centre.host && <p className="small muted">Blood centre: {centre.host}</p>}
    </> : <p className="address"><MapPin size={16} aria-hidden="true" />{locationLabel(plan)}</p>}
    {!demo && (centre.phone
      ? <a className="call" href={'tel:' + centre.phone.replace(/[^\d+]/g, '')}><Phone size={16} />{centre.phone}</a>
      : <p className="small muted">Phone number unavailable.</p>)}
  </article>;
}

function Results({ result, replay }) {
  if (!result) return null;
  const demo = result.source === 'demo';
  const { plan, centres } = result;
  const stock = plan.task === 'stock';
  const details = stock ? [locationLabel(plan), bloodLabel(plan.group), plan.component]
    : [locationLabel(plan), plan.task === 'camps' ? dateRange(plan) : null].filter(Boolean);
  const notice = demo ? 'These records are fictional.' : {
    stock: 'Call the blood centre with your hospital team to confirm stock and collection requirements.',
    directory: 'Contact listings do not show stock. Call the centre to confirm services and opening hours.',
    camps: 'Confirm the schedule and venue with the organiser before travelling.',
  }[plan.task];
  return <section className="results" aria-labelledby="results-title">
    <div className="section-title results-title">
      <div><h1 id="results-title" tabIndex="-1">{stock ? 'Search results' : tasks[plan.task]}</h1>
        <p className="muted">{details.join(' · ')}</p>
      </div>
      <div className="result-actions">
        <span className={demo ? 'demo-label' : 'small muted'}>{demo ? 'Fictional demo data' : 'Source: e-RaktKosh'}</span>
        <button className="icon-button" type="button" aria-label="Read results aloud" title="Read results aloud" onClick={replay}><Volume2 size={18} aria-hidden="true" /></button>
      </div>
    </div>
    <div className="result-note">
      <Info size={18} aria-hidden="true" />
      <div>{notice}{!demo && <> <a href={official[plan.task]} target="_blank" rel="noreferrer">View on e-RaktKosh</a>.</>}</div>
    </div>
    <div className="result-meta"><strong>{centres.length} {centres.length === 1 ? 'listing' : 'listings'}</strong>
      {!demo && <span className="small muted">Retrieved {formatTime(result.fetchedAt)} IST</span>}
    </div>
    {centres.length ? <div className={stock ? 'centre-grid stock-list' : 'centre-grid'}>
      {centres.map((centre, index) => stock
        ? <CentreCard key={centre.id + ':' + index} centre={centre} demo={demo} units={plan.units} />
        : <DiscoveryCard key={centre.id + ':' + index} centre={centre} demo={demo} plan={plan} />)}
    </div> : <p className="empty">{plan.task === 'camps' ? 'No camps were listed for those dates. Try a wider date range or another location.' : 'No centres were returned for this search. Try another location or open e-RaktKosh.'}</p>}
  </section>;
}

function App() {
  const [health, setHealth] = useState(null);
  const [mode, setMode] = useState('live');
  const [plan, setPlan] = useState(null);
  const [missing, setMissing] = useState([]);
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState('');
  const [autoSend, setAutoSend] = useState(true);
  const [busy, setBusy] = useState(null);
  const [spokenReplies, setSpokenReplies] = useState(true);
  const [chosenLanguage, setChosenLanguage] = useState(() => savedLanguage() || 'en');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [voiceState, setVoiceState] = useState('loading');
  const [downloadDismissed, setDownloadDismissed] = useState(true);
  const [voiceProgress, setVoiceProgress] = useState({ stage: 'download' });
  const [reloadVoice, setReloadVoice] = useState(0);
  const [player] = useState(createVoicePlayer);
  const [audioNotice, setAudioNotice] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [screen, setScreen] = useState('search');
  const input = useRef(null);
  const turnList = useRef(null);
  const lock = useRef(false);
  const sendTimer = useRef(null);
  const composing = useRef(false);
  const demo = mode === 'demo';
  const language = chosenLanguage || 'en';

  function cancelAutoSend() {
    clearTimeout(sendTimer.current);
    sendTimer.current = null;
  }

  function scheduleSend(field) {
    cancelAutoSend();
    if (!autoSend || composing.current || lock.current || !field.value.trim()) return;
    const value = field.value;
    sendTimer.current = setTimeout(() => {
      sendTimer.current = null;
      if (field.isConnected && field.value === value && !composing.current && !lock.current) {
        field.form?.requestSubmit();
      }
    }, 700);
  }

  useEffect(() => () => clearTimeout(sendTimer.current), []);

  useEffect(() => {
    if (turnList.current) turnList.current.scrollTop = turnList.current.scrollHeight;
  }, [turns]);

  useEffect(() => {
    fetch('/api/health').then(r => r.ok ? r.json() : null).then(setHealth).catch(() => {});
  }, []);

  useEffect(() => {
    if (!chosenLanguage) return;
    let active = true;
    setVoiceState('loading');
    player.warm(chosenLanguage, progress => { if (active) setVoiceProgress(progress); }).then(({ cached }) => {
      if (active) setVoiceState(cached ? 'cached' : 'ready');
    }).catch(() => {
      if (active) setVoiceState('failed');
    });
    return () => { active = false; };
  }, [chosenLanguage, player, reloadVoice]);

  function chooseLanguage(id) {
    player.stop();
    player.unlock();
    setAudioNotice('');
    if (id !== chosenLanguage) {
      setVoiceState('loading');
      setVoiceProgress({ stage: 'download' });
      setDownloadDismissed(false);
      setChosenLanguage(id);
    }
    try { localStorage.setItem(voicePreference, id); } catch {}
    setPickerOpen(false);
  }

  function deviceSpeech(value, replyLanguage) {
    const synthesis = window.speechSynthesis;
    if (!synthesis) {
      setAudioNotice('Audio is unavailable on this device. Search details are still on screen.');
      return;
    }
    const locale = speechLocale(replyLanguage);
    const voices = synthesis.getVoices();
    const matching = voices.filter(voice => voice.lang.toLowerCase().split('-')[0] === locale.slice(0, 2));
    const voice = matching.find(item => item.lang === locale && item.localService)
      || matching.find(item => item.localService) || matching.find(item => item.lang === locale) || matching[0];
    synthesis.cancel();
    if (voices.length && !voice && replyLanguage !== 'en') {
      setAudioNotice(`This device has no matching ${languageById[replyLanguage].name} voice. Retry the Ninada download to hear replies.`);
      return;
    }
    const message = new SpeechSynthesisUtterance(value);
    message.lang = voice?.lang || locale;
    if (voice) message.voice = voice;
    message.onerror = event => {
      if (['interrupted', 'canceled'].includes(event.error)) return;
      setAudioNotice('Audio could not play. Select the speaker button to retry.');
    };
    synthesis.speak(message);
  }

  function speak(value, replyLanguage = language, field, { review = false, replay = false } = {}) {
    setAudioNotice('');
    if (voiceState === 'failed' && !field) { deviceSpeech(value, replyLanguage); return; }
    const cue = review ? normalizeVoiceText(confirmationCue(replyLanguage), replyLanguage) : undefined;
    player.speak(normalizeVoiceText(value, replyLanguage), replyLanguage, field, { cue, replay }).catch(() => deviceSpeech(value, replyLanguage));
  }

  function reset(nextMode = mode) {
    cancelAutoSend();
    player.stop();
    setMode(nextMode);
    setScreen('search');
    setAudioNotice('');
    setPlan(null);
    setMissing([]);
    setTurns([]);
    setDraft('');
    setError('');
    setResult(null);
  }

  async function run(action, task, replyLanguage = language) {
    if (lock.current) return;
    lock.current = true;
    setError('');
    setBusy(action);
    try { await task(); }
    catch (e) {
      const message = e.message || 'Please try again.';
      setError(message);
      if (spokenReplies) speak(retryReply(replyLanguage), replyLanguage, 'retry');
    }
    finally { lock.current = false; setBusy(null); }
  }

  function applyInterpretation(text, data) {
    const replyLanguage = language;
    const reply = readRequest(data.plan, data.missing, replyLanguage);
    setTurns(previous => [...previous, { text, reply, language: replyLanguage }]);
    setPlan(data.plan);
    setMissing(data.missing);
    setResult(null);
    setDraft('');
    if (spokenReplies) speak(reply, replyLanguage, data.missing[0], { review: !data.missing.length });
  }

  function replayRequest() {
    player.unlock();
    if (plan) speak(readRequest(plan, missing, language), language, missing[0], { review: !missing.length, replay: true });
  }
  function replayResults() {
    player.unlock();
    if (result) speak(readResults(result, language), language, undefined, { replay: true });
  }

  async function submit(event) {
    event.preventDefault();
    cancelAutoSend();
    if (composing.current) return;
    const text = draft.trim();
    if (!text || lock.current) return;
    player.unlock();
    const command = text.toLowerCase().replace(/[.!?।]+$/u, '').trim();
    const action = localCommand(text, language);
    if (action === 'confirm' || /^(confirm (the )?search|search now|search (karo|karo please)|सर्च करो|सर्च कीजिए|खोज शुरू करो|खोज शुरू कीजिए)$/u.test(command)) {
      if (!plan || missing.length) {
        setError('Complete the request before confirming the search.');
        if (spokenReplies) replayRequest();
        return;
      }
      setDraft('');
      await search();
      input.current?.focus();
      return;
    }
    if (action === 'results' || /^(read (the )?(results|request)( aloud)?|(results?|request) (padho|padh do|sunao)|नतीजे (पढ़ो|सुनाओ)|रिज़ल्ट (पढ़ो|सुनाओ)|अनुरोध (पढ़ो|सुनाओ))$/u.test(command)) {
      const readPlan = /request|अनुरोध/u.test(command);
      if (!(readPlan ? plan : result)) { setError(readPlan ? 'Dictate a request first.' : 'Run a search first.'); return; }
      setDraft('');
      setError('');
      if (readPlan) replayRequest();
      else replayResults();
      return;
    }
    await run('interpret', async () => {
      const data = await post('interpret', { text, current: plan, language });
      applyInterpretation(text, data);
    });
    input.current?.focus();
  }

  function sample(step) {
    player.unlock();
    return run('interpret', async () => {
      const data = await post('demo', { step, current: plan });
      applyInterpretation(demoUtterances[step], data);
    });
  }

  async function search() {
    if (!plan || missing.length) return;
    cancelAutoSend();
    player.unlock();
    player.stop();
    await run('search', async () => {
      const searchServer = () => post('search', { plan, demo });
      const next = !demo && plan.task === 'stock'
        ? await import('./stock-source.mjs').then(({ searchPublicStock }) => searchPublicStock(plan)).catch(searchServer)
        : await searchServer();
      setResult(next);
      setScreen('results');
    });
  }

  useEffect(() => {
    if (!result || screen !== 'results') return;
    window.scrollTo(0, 0);
    document.querySelector('#results-title')?.focus({ preventScroll: true });
    // Allow the result screen to paint before starting playback.
    let playbackFrame;
    const paint = requestAnimationFrame(() => {
      playbackFrame = requestAnimationFrame(() => {
        if (spokenReplies) speak(readResults(result, language));
      });
    });
    return () => { cancelAnimationFrame(paint); cancelAnimationFrame(playbackFrame); };
  }, [result, screen]);

  function backToSearch() {
    player.stop();
    setScreen('search');
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      const target = input.current || document.getElementById('conversation-title');
      target?.focus({ preventScroll: true });
    });
  }

  return <>
    <VoicePicker open={pickerOpen} current={chosenLanguage} choose={chooseLanguage} dismiss={() => setPickerOpen(false)} />
    <VoiceDownload open={!pickerOpen && voiceState === 'loading' && !downloadDismissed}
      language={language} progress={voiceProgress} dismiss={() => setDownloadDismissed(true)} />
    <header className="topbar"><div className="top-inner">
      <a className="brand" href="/" aria-label="Rakt Khoj home"><span className="brand-icon"><Droplet size={21} aria-hidden="true" /></span>Rakt Khoj</a>
      <div className="toolbar-actions" role="group" aria-label="Voice settings">
        <button type="button" className="reset language-button" disabled={!!busy} aria-label={`Change voice language, ${languageById[language].name}`} onClick={() => { cancelAutoSend(); setPickerOpen(true); }}>
          <Languages size={18} aria-hidden="true" /> {languageById[language].name}<ChevronDown size={16} aria-hidden="true" />
        </button>
        <button type="button" className="reset audio-toggle" aria-label="Spoken replies" title={spokenReplies ? 'Mute spoken replies' : 'Turn on spoken replies'} aria-pressed={spokenReplies} onClick={() => {
          if (spokenReplies) player.stop();
          else player.unlock();
          setSpokenReplies(!spokenReplies);
        }}>{spokenReplies ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}<span>{spokenReplies ? 'Audio on' : 'Audio off'}</span></button>
      </div>
    </div></header>
    <main>
      {screen === 'results' && result ? <div className="results-screen">
        <div className="results-nav">
          <button type="button" className="secondary" onClick={backToSearch}><ArrowLeft size={17} /> Back to search</button>
        </div>
        <Results result={result} replay={replayResults} />
        {audioNotice && <div className="error" role="status">{audioNotice}</div>}
      </div> : <>
      <section className="intro" aria-labelledby="page-title">
        <h1 id="page-title">Find blood stock</h1>
        <p>Say what your hospital requested, then check reported stock at blood centres in India.</p>
      </section>
      <div className="toolbar">
        <div className="modes" role="group" aria-label="Search mode">
          <button type="button" aria-pressed={!demo} disabled={!!busy} onClick={() => demo && reset('live')}>Live search</button>
          <button type="button" aria-pressed={demo} disabled={!!busy} onClick={() => !demo && reset('demo')}>Try a demo</button>
        </div>
        <div className="toolbar-actions">
          {turns.length > 0 && <button type="button" className="reset" disabled={!!busy} onClick={() => reset()}><RotateCcw size={16} /> Start over</button>}
        </div>
      </div>
      <div className="workspace">
        <section className="panel conversation" aria-labelledby="conversation-title" aria-busy={busy === 'interpret'}>
          <div className="conversation-heading">
            <span className="wave"><AudioLines size={22} strokeWidth={1.65} aria-hidden="true" /></span>
            <div><h2 id="conversation-title" tabIndex={-1}>{demo ? 'Try a sample request' : 'What are you looking for?'}</h2>
              <p className="small muted">{demo ? 'The demo uses fictional results.' : 'Use your Wispr Flow shortcut in the field below.'}</p></div>
          </div>
          {turns.length > 0 && <div className="turns" ref={turnList} role="log" aria-label="Search conversation" aria-live="polite" tabIndex={0}>
            {turns.map((turn, index) => <div className="turn" key={index}>
              <div className="utterance"><span className="speaker">You</span><p>{turn.text}</p></div>
              <div className="reply"><span className="speaker">Rakt Khoj</span><p lang={speechLocale(turn.language)}>{turn.reply}</p></div>
            </div>)}
          </div>}
          {demo ? <div className="demo-controls">
            <div className="demo-buttons">
              {!plan && <>
                <button className="primary" type="button" disabled={!!busy} onClick={() => sample(0)}>Try blood stock <ArrowRight size={16} /></button>
                <button className="secondary" type="button" disabled={!!busy} onClick={() => sample(4)}>Try centre contacts</button>
                <button className="secondary" type="button" disabled={!!busy} onClick={() => sample(5)}>Try donation camps</button>
              </>}
              {plan && missing.length > 0 && <button className="primary" type="button" disabled={!!busy} onClick={() => sample(3)}>Say “packed red blood cells” <ArrowRight size={16} /></button>}
              {plan?.task === 'stock' && !missing.length && <button className="secondary" type="button" disabled={!!busy || plan.governmentOnly} onClick={() => sample(1)}>Government centres only</button>}
              {plan?.task === 'stock' && !missing.length && <button className="secondary" type="button" disabled={!!busy || plan.group === 'B-Ve'} onClick={() => sample(2)}>Change to B negative</button>}
            </div>
          </div> : <form onSubmit={submit} className="composer">
            {health?.groq === false && <div className="key-note"><Info size={16} aria-hidden="true" /><span>Live dictation is unavailable right now. <button type="button" className="text-button" onClick={() => reset('demo')}>Try the demo</button></span></div>}
            <label className="sr-only" htmlFor="dictation">{plan ? 'Dictate a correction or answer' : 'Dictate with Wispr Flow'}</label>
            <div className="input-wrap">
              <textarea id="dictation" ref={input} value={draft} maxLength={3000} rows={2} readOnly={!!busy}
                onPointerDown={player.unlock}
                onChange={event => {
                  setDraft(event.target.value);
                  if (event.nativeEvent.inputType === 'insertFromPaste') scheduleSend(event.currentTarget);
                  else cancelAutoSend();
                }}
                onCompositionStart={() => { composing.current = true; cancelAutoSend(); }}
                onCompositionEnd={() => { composing.current = false; }}
                placeholder={plan ? 'Add a detail or correct your request' : 'Say what you need and where'}
                onKeyDown={event => {
                  if (event.key === 'Escape') cancelAutoSend();
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form.requestSubmit();
                  }
                }}
                aria-describedby="dictation-help" />
              <button className="primary send" type="submit" disabled={!!busy || !draft.trim()}>
                {busy === 'interpret' ? 'Reading…' : 'Send'}
                {busy === 'interpret' ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
              </button>
            </div>
            <div className="composer-options">
              <label className="auto-send"><input type="checkbox" checked={autoSend} onChange={event => {
                cancelAutoSend();
                setAutoSend(event.target.checked);
              }} /> Auto-send pasted text</label>
              <span className="small muted" id="dictation-help">{plan && !missing.length ? <>Say <span lang={speechLocale(language)}>“{regional[language]?.confirm || (language === 'hi' ? 'खोज शुरू करो' : language === 'hinglish' ? 'सर्च करो' : 'confirm search')}”</span> when ready.</>
                : 'Press Enter to send. Leave out patient names and IDs.'}</span>
            </div>
          </form>}
          {plan && !missing.length && <a className="review-jump" href="#request-title">Review before searching <ArrowRight size={16} aria-hidden="true" /></a>}
          {error && <div className="error" role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</div>}
          {audioNotice && <div className="error" role="status"><Volume2 size={18} aria-hidden="true" />{audioNotice}</div>}
          {!demo && !turns.length && <div className="examples">
            <h3>What you can say</h3>
            <ul><li>“{examples[0]}”</li><li>“Find blood centre contacts in Lucknow.”</li><li lang="hi">“दिल्ली में इस वीकेंड ब्लड डोनेशन कैंप ढूँढो।”</li></ul>
          </div>}
          {spokenReplies && ['loading', 'failed'].includes(voiceState) && <div className="voice-status" role="status">
            {voiceState === 'loading' ? <button type="button" className="text-button" onClick={() => setDownloadDismissed(false)}>Voice download in progress</button>
              : <button type="button" className="text-button" onClick={() => { setVoiceProgress({ stage: 'download' }); setDownloadDismissed(false); setReloadVoice(value => value + 1); }}>Retry spoken replies setup</button>}
          </div>}
        </section>
        <RequestCard plan={plan} missing={missing} demo={demo} busy={busy} search={search} replay={replayRequest} />
      </div>
      {result && <button type="button" className="secondary view-previous" onClick={() => setScreen('results')}>View results <ArrowRight size={16} /></button>}
      </>}
      <footer><span>Independent prototype</span><a href={portal} target="_blank" rel="noreferrer">Official e-RaktKosh stock search <ArrowUpRight size={16} aria-hidden="true" /></a></footer>
    </main>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
