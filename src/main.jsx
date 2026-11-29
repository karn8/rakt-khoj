import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, CalendarDays, Check, CircleAlert, Clock3, Droplet,
  FlaskConical, Info, Languages, LoaderCircle, MapPin, Mic, Phone, RotateCcw, Search, Volume2,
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
    <h2 id="voice-title">Choose your voice language</h2>
    <p className="muted">Dictate and hear replies in this language. Voice downloads range from 23 to 29 MB and are cached after setup.</p>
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
    <h2 id="download-title">Set up the {languageById[language].name} voice</h2>
    <p className="muted">Your browser saves this voice for future visits.</p>
    <div className="download-progress">
      <p>{complete ? 'Preparing the voice model…' : megabytes ? `${megabytes.toFixed(1)} MB downloaded` : 'Connecting to the download…'}
        {fraction !== null && <strong> {Math.round(fraction * 100)}%</strong>}</p>
      <progress aria-label="Voice model download" max="1" value={complete ? 1 : fraction ?? undefined} />
    </div>
    <button className="secondary" type="button" onClick={dismiss}>Continue while it loads</button>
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
    ['Location', location], ['Blood group', bloodLabel(plan?.group)],
    ['Component', plan?.component], ['Units', plan?.units],
    ['Centre type', plan && (plan.governmentOnly ? 'Government only' : 'All types')],
  ] : [
    ['Search', tasks[plan.task]], ['Location', location],
    ...(plan.task === 'camps' ? [['Dates', dateRange(plan)]] : []),
  ];
  const ready = plan && !missing.length;

  return <section className="panel request" aria-labelledby="request-title">
    <div className="section-title">
      <h2 id="request-title">Review your request</h2>
      <span className={'tag ' + (ready ? 'rose' : '')}>{ready ? 'Ready to confirm' : plan ? 'Needs a detail' : 'Awaiting dictation'}</span>
    </div>
    <dl className="facts">
      {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || <span className="muted">—</span>}</dd></div>)}
    </dl>
    {ready && stock && !plan.units && <p className="small muted">No quantity specified. Results will show the reported stock for this group.</p>}
    <div className="request-actions">
      <button className="primary" type="button" disabled={!ready || !!busy} onClick={search}>
        {busy === 'search' ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />}
        {busy === 'search' ? 'Searching…' : demo ? 'Confirm & search demo' : 'Confirm & search'}
      </button>
      {plan && <button className="icon-button" type="button" aria-label="Read request aloud"
        onClick={replay}>
        <Volume2 size={19} />
      </button>}
    </div>
  </section>;
}

function CentreCard({ centre, demo, units }) {
  const stock = centre.stock === null ? 'Stock unknown' : centre.stock === 0 ? 'No stock reported' : `${centre.stock} reported ${centre.stock === 1 ? 'unit' : 'units'}`;
  return <article className="centre">
    <div className="centre-heading">
      <div><p className="small muted category">{centre.category}</p><h3>{centre.name}</h3></div>
      <span className="tag">{stock}</span>
    </div>
    <p className="address"><MapPin size={16} aria-hidden="true" />{centre.address}</p>
    <p className="stamp"><Clock3 size={15} aria-hidden="true" />{centre.updatedAt ? `${formatTime(centre.updatedAt)} IST · ${freshness[centre.freshness]}` : 'Report time unavailable'}</p>
    {centre.stock > 0 && units && centre.stock < units && <p className="small muted">Below the requested quantity.</p>}
    {centre.warnings.length > 0 && <ul className="issues">{centre.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
    {!demo && centre.phone && !centre.suspicious && <a className="call" href={'tel:' + centre.phone.replace(/[^\d+]/g, '')}><Phone size={16} />{centre.phone}</a>}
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
      <div><h2 id="results-title" tabIndex="-1">{stock ? 'Search results' : tasks[plan.task]}</h2>
        <p className="muted">{details.join(' · ')}</p>
      </div>
      <div className="result-actions">
        <span className="tag rose">{demo ? 'Fictional demo data' : 'Source: e-RaktKosh'}</span>
        <button className="icon-button" type="button" aria-label="Read results aloud" onClick={replay}><Volume2 size={19} /></button>
      </div>
    </div>
    {!demo && <p className="small muted">Retrieved {formatTime(result.fetchedAt)} IST.{stock && ' Each centre has its own stock report time.'}</p>}
    <div className="result-note">
      <Info size={18} aria-hidden="true" />
      <div>{notice}{!demo && <> <a href={official[plan.task]} target="_blank" rel="noreferrer">View on e-RaktKosh</a>.</>}</div>
    </div>
    {centres.length ? <div className="centre-grid">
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
  const [chosenLanguage, setChosenLanguage] = useState(savedLanguage);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [voiceState, setVoiceState] = useState('loading');
  const [downloadDismissed, setDownloadDismissed] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState({ stage: 'download' });
  const [reloadVoice, setReloadVoice] = useState(0);
  const [player] = useState(createVoicePlayer);
  const [audioNotice, setAudioNotice] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [screen, setScreen] = useState('search');
  const input = useRef(null);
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
      setResult(null);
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
    requestAnimationFrame(() => { window.scrollTo(0, 0); input.current?.focus({ preventScroll: true }); });
  }

  return <>
    <VoicePicker open={!chosenLanguage || pickerOpen} current={chosenLanguage} choose={chooseLanguage} dismiss={() => setPickerOpen(false)} />
    <VoiceDownload open={!!chosenLanguage && !pickerOpen && voiceState === 'loading' && !downloadDismissed}
      language={language} progress={voiceProgress} dismiss={() => setDownloadDismissed(true)} />
    <header className="topbar"><div className="top-inner">
      <a className="brand" href="/" aria-label="Rakt Khoj home"><span className="brand-icon"><Droplet size={21} aria-hidden="true" /></span>Rakt Khoj</a>
      <a className="source-link" href={portal} target="_blank" rel="noreferrer">e-RaktKosh <ArrowUpRight size={16} aria-hidden="true" /></a>
    </div></header>
    <main>
      {screen === 'results' && result ? <div className="results-screen">
        <div className="results-nav">
          <button type="button" className="secondary" onClick={backToSearch}><ArrowLeft size={17} /> Back to search</button>
          {spokenReplies && <button type="button" className="reset" onClick={() => { player.stop(); setSpokenReplies(false); }}><Volume2 size={17} /> Mute replies</button>}
        </div>
        <Results result={result} replay={replayResults} />
        {audioNotice && <div className="error" role="status">{audioNotice}</div>}
      </div> : <>
      <section className="intro" aria-labelledby="page-title">
        <h1 id="page-title">Find blood services<br />by speaking.</h1>
        <p>Check reported blood stock, find a centre’s number, or look for an upcoming donation camp.</p>
      </section>
      <div className="toolbar">
        <div className="modes" role="group" aria-label="Search mode">
          <button type="button" aria-pressed={!demo} disabled={!!busy} onClick={() => demo && reset('live')}><Mic size={16} /> Voice search</button>
          <button type="button" aria-pressed={demo} disabled={!!busy} onClick={() => !demo && reset('demo')}><FlaskConical size={16} /> Try a demo</button>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="reset" disabled={!!busy} aria-label="Change voice language" onClick={() => { cancelAutoSend(); setPickerOpen(true); }}>
            <Languages size={16} /> {languageById[language].name}
          </button>
          <button type="button" className="reset" aria-pressed={spokenReplies} onClick={() => {
            if (spokenReplies) player.stop();
            else player.unlock();
            setSpokenReplies(!spokenReplies);
          }}><Volume2 size={16} /> {spokenReplies ? 'Spoken replies on' : 'Speak replies'}</button>
          {turns.length > 0 && <button type="button" className="reset" disabled={!!busy} onClick={() => reset()}><RotateCcw size={16} /> Start over</button>}
        </div>
      </div>
      {chosenLanguage && <p className="voice-status small muted" role="status">
        {voiceState === 'loading' && <button type="button" className="text-button" onClick={() => setDownloadDismissed(false)}>View voice download</button>}
        {voiceState === 'ready' && 'Ninada voice ready.'}
        {voiceState === 'cached' && 'Ninada voice ready and cached on this device.'}
        {voiceState === 'failed' && <>Ninada could not load. <button type="button" className="text-button" onClick={() => {
          setVoiceProgress({ stage: 'download' }); setDownloadDismissed(false); setReloadVoice(value => value + 1);
        }}>Retry voice setup</button></>}
      </p>}
      <div className="workspace">
        <section className="panel conversation" aria-labelledby="conversation-title">
          <div className="section-title"><h2 id="conversation-title">{demo ? 'Demo conversation' : 'Your conversation'}</h2><span className="tag">{demo ? 'Sample utterances' : 'Wispr Flow'}</span></div>
          {turns.length ? <div className="turns" aria-live="polite">
            {turns.map((turn, index) => <div className="turn" key={index}><p className="utterance">{turn.text}</p><p className="reply" lang={speechLocale(turn.language)}><AudioLines size={17} aria-hidden="true" />{turn.reply}</p></div>)}
          </div> : <div className="welcome">
            <span className="wave"><AudioLines size={28} aria-hidden="true" /></span>
            <div><p className="example-label">{demo ? 'Try this example' : 'You can say'}</p><p className="example">“{demo ? demoUtterances[0] : examples[0]}”</p></div>
          </div>}
          {!demo && !turns.length && <ul className="voice-examples">
            <li>“Find blood centre contacts in Lucknow.”</li>
            <li lang="hi">“दिल्ली में इस वीकेंड ब्लड डोनेशन कैंप ढूँढो।”</li>
          </ul>}
          {demo ? <div className="demo-controls">
            <p className="small muted">This walkthrough uses sample requests and fictional results.</p>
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
            {health?.groq === false && <div className="key-note"><Info size={16} aria-hidden="true" /><span>Groq key is missing. <button type="button" className="text-button" onClick={() => reset('demo')}>Try the demo</button> to explore the flow.</span></div>}
            <label htmlFor="dictation">{plan ? 'Dictate a correction or answer' : 'Dictate with Wispr Flow'}</label>
            <div className="input-wrap">
              <textarea id="dictation" ref={input} value={draft} maxLength={3000} rows={2} readOnly={!!busy}
                onPointerDown={player.unlock}
                onChange={event => { setDraft(event.target.value); scheduleSend(event.currentTarget); }}
                onCompositionStart={() => { composing.current = true; cancelAutoSend(); }}
                onCompositionEnd={event => { composing.current = false; scheduleSend(event.currentTarget); }}
                placeholder="Click here, then use your Flow shortcut"
                onKeyDown={event => {
                  if (event.key === 'Escape') cancelAutoSend();
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form.requestSubmit();
                  }
                }}
                aria-describedby="dictation-help" />
              <button className="primary send" type="submit" disabled={!!busy || !draft.trim()} aria-label="Review dictation">
                {busy === 'interpret' ? <LoaderCircle size={19} className="spin" /> : <ArrowRight size={20} />}
              </button>
            </div>
            <p className="small muted" id="dictation-help">{autoSend ? 'Dictate with Wispr Flow. The text sends automatically after a short pause.' : 'Use Wispr Flow, then press Enter to send.'} Leave out patient names and IDs. Say <span lang={speechLocale(language)}>“{regional[language]?.confirm || (language === 'hi' ? 'खोज शुरू करो' : language === 'hinglish' ? 'सर्च करो' : 'confirm search')}”</span> to run the search.</p>
            <label className="auto-send"><input type="checkbox" checked={autoSend} onChange={event => {
              cancelAutoSend();
              setAutoSend(event.target.checked);
            }} /> Auto-send dictation</label>
          </form>}
          {error && <div className="error" role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</div>}
          {audioNotice && <div className="error" role="status"><Volume2 size={18} aria-hidden="true" />{audioNotice}</div>}
        </section>
        <RequestCard plan={plan} missing={missing} demo={demo} busy={busy} search={search} replay={replayRequest} />
      </div>
      {result && <button type="button" className="secondary view-previous" onClick={() => setScreen('results')}>View results <ArrowRight size={16} /></button>}
      </>}
      <footer><span><Check size={16} aria-hidden="true" /> Independent prototype</span><a href={portal} target="_blank" rel="noreferrer">Open the official stock search <ArrowUpRight size={15} aria-hidden="true" /></a></footer>
    </main>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
