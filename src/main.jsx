import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowRight, Boxes, CalendarDays, Check, ChevronRight, CircleHelp, Folder, Layers3, Plus, Trash2, Workflow } from 'lucide-react'
import './style.css'
import { detectApplicationType } from './application-type.js'

const kinds = {
  booking: { title: 'Booking', detail: 'Appointments, schedules and reservations', icon: CalendarDays, example: 'Build a booking app for a dental clinic. Let patients request an appointment and let staff manage available time slots.' },
  inventory: { title: 'Inventory', detail: 'Products, stock and movements', icon: Boxes, example: 'Build an inventory app for a small shop. Track products. Record stock movements. Notify staff when stock is low.' },
}
const stages = ['Project brief', 'Clarification', 'Review', 'Confirmed', 'Architecture']
const activeStage = { clarification: 1, review: 2, confirmed: 3, designed: 4 }
const status = { ready: 'Ready', clarified: 'Clarified', assumed: 'Assumed', client_added: 'Added', client_edited: 'Edited' }

function briefWithAnswers(brief, answers) {
  if (!answers.length) return brief
  return [brief.trim(), ...answers.map(({ question, answer }) => `Clarification for “${question}” — ${answer}`)].join('\n\n')
}

function responseError(payload) {
  return new Error(typeof payload.detail === 'string' ? payload.detail : 'Check your input and try again.')
}

async function readOperation(response, onProgress) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) throw new Error('The progress connection closed before the operation finished. Reopen the project to check its status.')
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        if (!line) continue
        const event = JSON.parse(line)
        if (event.type === 'progress') onProgress(event.message)
        else if (event.type === 'error') throw responseError(event.data)
        else if (event.type === 'result') return event.data
      }
    }
  } finally {
    reader.releaseLock()
  }
}

async function api(path, data, onProgress) {
  const response = await fetch('/api/projects' + path, data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: onProgress ? 'application/x-ndjson' : 'application/json' },
    body: JSON.stringify(data),
  })
  if (onProgress && response.headers.get('content-type')?.includes('application/x-ndjson')) {
    return readOperation(response, onProgress)
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw responseError(payload)
  }
  return response.json()
}

function Architecture({ project, onValidate, onRebuild, busy }) {
  const { tables, routes, pages, constraints = [], open_questions: questions, traceability, sql, openapi } = project.architecture
  const report = project.validation
  const [traceFilter, setTraceFilter] = useState('')
  const visibleTrace = traceability?.filter(item => `${item.requirement_id} ${item.text}`.toLowerCase().includes(traceFilter.toLowerCase()))
  const trace = ids => <small className="trace">Requirements {ids.join(', ')}</small>
  function download(filename, contents, type) {
    const url = URL.createObjectURL(new Blob([contents], { type }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="architecture" aria-label="Architecture artifact">
    <section className="architecture-handoff" aria-labelledby="handoff-title">
      <h2 id="handoff-title">Developer handoff</h2>
      {questions.length > 0 && <p>{questions.length} open {questions.length === 1 ? 'design decision' : 'design decisions'} before implementation.</p>}
      <div className="handoff-actions">
        {sql && <button type="button" className="secondary" onClick={() => download('schema.sql', sql, 'text/plain')}>Download PostgreSQL schema</button>}
        {openapi && <button type="button" className="secondary" onClick={() => download('openapi.json', JSON.stringify(openapi, null, 2), 'application/json')}>Download OpenAPI contract</button>}
        <button type="button" className="secondary" onClick={() => {
          const artifact = { projectId: project.id, requirements: project.requirements, ...project.architecture, validation: report }
          download('srds-architecture.json', JSON.stringify(artifact, null, 2), 'application/json')
        }}>Download blueprint JSON</button>
        {!sql && <button type="button" className="primary" onClick={onRebuild} disabled={busy}>Build typed handoff</button>}
      </div>
      {!sql && report && <p>Upgrading this blueprint clears its prior sandbox report. Run validation again afterward.</p>}
      {traceability && <nav aria-label="Blueprint sections">
        <a href="#architecture-schema">Database</a><a href="#architecture-api">API</a>
        <a href="#architecture-pages">Pages</a><a href="#architecture-trace">Traceability</a>
        <a href="#sandbox-title">Sandbox</a>
      </nav>}
    </section>
    <section id="architecture-schema" tabIndex={-1}><h2>Database schema</h2>
      {tables.length === 0 && <p>No matching schema. Review the open design decisions.</p>}
      {tables.map(table => <article key={table.name}><strong><code>{table.name}</code></strong>
        {table.columns ? <ul className="schema-columns">{table.columns.map(column => <li key={column.name}>
          <code>{column.name}</code><span>{column.type}</span>
          {column.primary_key && <small>Primary key</small>}
          {column.references && <small>References {column.references.table}.{column.references.column}</small>}
        </li>)}</ul> : <ul>{table.fields.map(field => <li key={field}><code>{field}</code></li>)}</ul>}
        {trace(table.requirement_ids)}
      </article>)}
    </section>
    <section id="architecture-api" tabIndex={-1}><h2>API contract</h2>
      {routes.length === 0 && <p>No routes could be mapped.</p>}
      {routes.map(route => {
        const operation = openapi?.paths[route.path]?.[route.method.toLowerCase()]
        return <article key={route.method + route.path}><code>{route.method} {route.path}</code>
          {operation && <div className="api-response-list">{Object.entries(operation.responses).map(([status, response]) => <span key={status}>{status} · {response.description}</span>)}</div>}
          {trace(route.requirement_ids)}
        </article>
      })}
    </section>
    <section id="architecture-pages" tabIndex={-1}><h2>Application pages</h2>
      {pages.length === 0 && <p>No pages could be mapped.</p>}
      {pages.map(page => <article key={page.path}><code>{page.path}</code>{trace(page.requirement_ids)}</article>)}
    </section>
    {constraints.length > 0 && <section><h2>Data and workflow rules</h2>
      {constraints.map((constraint, index) => <article key={constraint.table + index}><code>{constraint.table}</code><p>{constraint.rule}</p>{trace(constraint.requirement_ids)}</article>)}
    </section>}
    {questions.length > 0 && <section><h2>Open design decisions</h2>
      {questions.map(question => <article key={question.requirement_id}><strong>{question.requirement_id}</strong> · {question.text}<p>{question.reason}</p></article>)}
    </section>}
    {traceability && <section id="architecture-trace" tabIndex={-1}>
      <h2>Requirement traceability</h2>
      <p>{traceability.filter(item => item.status === 'mapped').length}/{traceability.length} requirements mapped</p>
      <label htmlFor="architecture-search">Find a requirement</label>
      <input id="architecture-search" type="search" placeholder="Search by ID or text" value={traceFilter} onChange={event => setTraceFilter(event.target.value)}/>
      {traceFilter && <small role="status">{visibleTrace.length} matching requirements</small>}
      {visibleTrace.length === 0 && <p>No matching requirements.</p>}
      {visibleTrace.map(item => <details key={item.requirement_id}>
        <summary><strong>{item.requirement_id}</strong> · {item.status === 'mapped' ? 'Mapped' : 'Needs decision'} · {item.text}</summary>
        {item.reason && <p>{item.reason}</p>}
        {Object.entries({ Tables: item.tables, Routes: item.routes, Pages: item.pages, Rules: item.rules })
          .filter(([, entries]) => entries.length > 0).map(([label, entries]) => <div key={label}>
            <strong>{label}</strong><ul>{entries.map(entry => <li key={entry}>{entry}</li>)}</ul>
          </div>)}
      </details>)}
    </section>}
    <section aria-labelledby="sandbox-title">
      <h2 id="sandbox-title" tabIndex={-1}>Sandbox validation and repair</h2>
      <p>Runs tests for supported business rules in Docker. A failed check can trigger up to three targeted repair cycles.</p>
      <button className="primary" type="button" onClick={onValidate} disabled={busy}>{busy ? 'Running sandbox…' : 'Run sandbox validation'}</button>
      {report && <div className="sandbox-report" aria-live="polite">
        {report.status === 'no_mapped_tests' ? <p>No sandbox tests mapped to these requirements. Supported rules are double-booking prevention, unique SKUs, and nonnegative stock.</p> : <>
          <h3>{report.status === 'passed' ? 'Mapped tests passed' : 'Human review required'}</h3>
          <p>{report.covered_requirements.length}/{report.confirmed_requirements} confirmed requirements covered · {report.repair_cycles} repair cycles</p>
          <p>First run: {report.runs[0].results.filter(test => test.passed).length}/{report.runs[0].results.length} passed · Final run: {report.runs.at(-1).results.filter(test => test.passed).length}/{report.runs.at(-1).results.length} passed</p>
          {report.runs.map(run => <article key={run.cycle}><strong>{run.cycle ? `Repair cycle ${run.cycle}` : 'Initial run'}</strong>
            <ul>{run.results.map(test => <li key={test.rule}>{test.passed ? 'Passed' : 'Failed'} · {test.rule.replaceAll('_', ' ')} · {test.requirement_ids.join(', ')}</li>)}</ul>
            {run.repair_applied && <small>Applied repair: {run.repair_applied.replaceAll('_', ' ')}</small>}
          </article>)}
        </>}
      </div>}
    </section>
  </section>
}

function EnhancementReview({ result, selected, onApply, onToggle, onAddAnswers }) {
  const [answers, setAnswers] = useState({})
  const pendingAnswers = result.questions.flatMap((question, index) => {
    const answer = answers[index]?.trim()
    return answer ? [{ question, answer }] : []
  })
  return <section className="enhancement-review" aria-labelledby="enhancement-title">
    <h2 id="enhancement-title">Brief enhancement</h2>
    <div className="brief-comparison">
      <article><h3>Original brief</h3><p>{result.original}</p></article>
      <article><h3>Suggested rewrite</h3><p>{result.enhanced_brief}</p>
        <button type="button" className="secondary" onClick={onApply}>Use rewritten brief</button>
      </article>
    </div>
    {result.scope_notes?.length > 0 && <section className="scope-notes"><h3>Outside the supported template</h3>
      <ul>{result.scope_notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
    </section>}
    {result.questions.length > 0 && <section><h3>Questions to clarify</h3>
      <div className="enhancement-questions">{result.questions.map((question, index) => <div key={index}>
        <label htmlFor={`enhancement-answer-${index}`}>{question}</label>
        <textarea id={`enhancement-answer-${index}`} rows="2" maxLength={700} placeholder="Enter your answer"
          value={answers[index] ?? ''} onChange={event => {
            const value = event.target.value
            setAnswers(current => ({ ...current, [index]: value }))
          }}/>
      </div>)}</div>
      <button type="button" className="secondary" disabled={!pendingAnswers.length}
        onClick={() => { if (onAddAnswers(pendingAnswers)) setAnswers({}) }}>Add answers to brief</button>
    </section>}
    {result.features.length > 0 && <section><h3>Suggested features</h3>
      <div className="enhancement-features">{result.features.map((feature, index) => <article key={index}>
        <strong>{feature.requirement}</strong>
        <p>{feature.reason}</p>
        <p><strong>Acceptance criterion</strong> · {feature.acceptance_criterion}</p>
        <button type="button" className="secondary" aria-pressed={selected.includes(index)} onClick={() => onToggle(index)}>
          {selected.includes(index) ? <Check size={17} aria-hidden="true"/> : <Plus size={17} aria-hidden="true"/>}
          {selected.includes(index) ? 'Selected' : 'Add feature'}
        </button>
      </article>)}</div>
    </section>}
  </section>
}

function App() {
  const [projects, setProjects] = useState([])
  const [project, setProject] = useState(null)
  const [kindOverride, setKindOverride] = useState(null)
  const [brief, setBrief] = useState('')
  const inferredKind = detectApplicationType(brief)
  const kind = kindOverride ?? inferredKind
  const [answer, setAnswer] = useState('')
  const [draft, setDraft] = useState([])
  const [busy, setBusy] = useState(false)
  const [enhancing, setEnhancing] = useState(false)
  const [enhancement, setEnhancement] = useState(null)
  const [briefAnswers, setBriefAnswers] = useState([])
  const [enhancementVersion, setEnhancementVersion] = useState(0)
  const [selectedFeatures, setSelectedFeatures] = useState([])
  const [agreementCheck, setAgreementCheck] = useState(false)
  const [checkingAgreement, setCheckingAgreement] = useState(false)
  const [progressLog, setProgressLog] = useState([])
  const [error, setError] = useState('')
  const step = project ? activeStage[project.stage] : 0
  const question = project?.requirements.find(row => row.status === 'needs_clarification')
  const suggestions = (project?.suggestions ?? []).filter(text => !draft.some(row => row.suggestion === text || row.text === text))
  const invalidDraft = !draft.length || draft.some(row => !row.text.trim())
  useEffect(() => {
    api('').then(history => setProjects(items => [
      ...items, ...history.filter(entry => !items.some(item => item.id === entry.id)),
    ])).catch(() => setError('Project history could not be loaded. Check the API connection.'))
  }, [])

  function show(next) {
    setProject(next)
    setAnswer('')
    setDraft(next.requirements.map(row => ({ ...row, key: row.id })))
    setProjects(items => [next, ...items.filter(item => item.id !== next.id)])
  }

  async function perform(operation) {
    setBusy(true)
    setError('')
    setProgressLog([])
    try { show(await operation(appendProgress)) }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  function appendProgress(message) {
    setProgressLog(items => [...items, message])
  }

  function newProject() {
    setProject(null)
    setBrief('')
    setKindOverride(null)
    setError('')
    setProgressLog([])
    setEnhancement(null)
    setBriefAnswers([])
    setSelectedFeatures([])
    setAgreementCheck(false)
  }

  function clearEnhancement() {
    setEnhancement(null)
    setSelectedFeatures([])
  }

  function updateBrief(nextBrief) {
    if ((kindOverride ?? detectApplicationType(nextBrief)) !== kind) clearEnhancement()
    setBrief(nextBrief)
  }

  function selectKind(override) {
    if ((override ?? inferredKind) !== kind) clearEnhancement()
    setKindOverride(override)
  }

  async function getEnhancement() {
    const original = brief
    setError('')
    setBusy(true)
    setEnhancing(true)
    setProgressLog([])
    try {
      const result = await api('/enhance', { kind, brief: original }, appendProgress)
      setEnhancement({ ...result, original })
      setEnhancementVersion(version => version + 1)
      setSelectedFeatures([])
    } catch (failure) {
      setError(failure.message)
    } finally {
      setEnhancing(false)
      setBusy(false)
    }
  }

  function addBriefAnswers(answers) {
    const combined = briefWithAnswers(brief, answers)
    if (combined.length > 5000) {
      setError('These answers would exceed the 5,000-character limit. Shorten your brief or answers and try again.')
      return false
    }
    setError('')
    setBriefAnswers(current => [...current, ...answers])
    updateBrief(combined)
    return true
  }

  function applyRewrittenBrief() {
    const combined = briefWithAnswers(enhancement.enhanced_brief, briefAnswers)
    if (combined.length > 5000) {
      setError('The rewrite and saved answers exceed 5,000 characters. You can edit the current brief directly.')
      return
    }
    setError('')
    updateBrief(combined)
  }

  function requestDraftAction(action) {
    return perform(progress => api('/' + project.id + '/' + action, {
      revision: project.revision, requirements: draft.map(({ id, text }) => ({ id, text })),
    }, progress))
  }

  async function checkDraftAgreement() {
    setCheckingAgreement(true)
    try { await requestDraftAction('agreement') }
    finally { setCheckingAgreement(false) }
  }

  function submit(event) {
    event.preventDefault()
    if (step === 4) return
    if (!project) {
      if (!kind || !brief.trim()) return
      const accepted_features = selectedFeatures.map(index => {
        const { requirement, acceptance_criterion } = enhancement.features[index]
        return { requirement, acceptance_criterion }
      })
      return perform(progress => api('', { kind, brief, accepted_features, agreement_check: agreementCheck }, progress))
    }
    if (question) return perform(progress => api('/' + project.id + '/answer', { revision: project.revision, answer }, progress))
    if (step === 3) return perform(progress => api('/' + project.id + '/design', { revision: project.revision }, progress))
    return requestDraftAction('confirm')
  }

  return <div className="shell">
    <a className="skip" href="#main">Skip to workspace</a>
    <aside className="sidebar" aria-label="Project navigation">
      <div className="brand"><span><Workflow size={21}/></span><div>SRDS Studio</div></div>
      <button className="new" onClick={newProject} disabled={busy}><Plus size={18}/> New project</button>
      <div className="nav-label">Recent projects</div>
      <div className="history">
        {projects.length === 0 && <p>No saved projects yet.</p>}
        {projects.map(item => <button key={item.id} disabled={busy} aria-current={project?.id === item.id ? 'page' : undefined} onClick={() => perform(() => api('/' + item.id))}><Folder size={16}/><span>{item.brief}</span></button>)}
      </div>
      <div className="sidebar-foot"><Layers3 size={16}/> Requirements workspace</div>
    </aside>
    <main id="main">
      <header className="top"><div>Workspace <ChevronRight size={15}/> <strong>{project ? kinds[project.kind].title + ' project' : 'New project'}</strong></div><span className="pill">{project?.mode === 'agreement' ? 'Agreement checked' : 'Local agent'}</span></header>
      <div className="page">
        <div className="intro">
          <div className="intro-copy">
            <h1>{['Start a new project', 'Clarify your requirements', 'Review requirements', 'Requirements confirmed', 'Application architecture'][step]}</h1>
            <p>{['Tell us what you want to build. The Requirements Agent will draft a list you can review and refine.', 'Resolve the open decision before reviewing your draft.', 'Edit the draft until it reflects what your application needs.', 'The Architect Agent can now turn these requirements into a technical blueprint.', 'Inspect the proposed schema, routes, and pages. Resolve any open design decisions before implementation.'][step]}</p>
          </div>
          <div className="intro-symbol" aria-hidden="true"><Workflow size={46} strokeWidth={1.4}/></div>
        </div>
        <div className="visually-hidden" role="status">{busy ? progressLog.at(-1) ?? 'Working on your request' : stages[step]}</div>
        <ol className="steps" aria-label="Project progress">{stages.map((label, index) => {
          const skipped = index === 1 && step > 1 && !project.clarifications?.length
          return <li key={label} className={index <= step && !skipped ? 'reached' : ''} aria-current={index === step ? 'step' : undefined}><span>{index < step && !skipped ? <Check size={15}/> : index + 1}</span>{skipped ? 'No clarification needed' : label}</li>
        })}</ol>
        <div className="columns">
          <section className="card work" aria-label={stages[step]}>
            {error && <div className="error" role="alert">{error}</div>}
            <form onSubmit={submit} aria-busy={busy}>
              {step === 0 && <>
                <fieldset disabled={busy}><legend>Application type</legend><div className="choices">{Object.entries(kinds).map(([value, data]) => <label className={kind === value ? 'selected' : ''} key={value}><input type="radio" name="kind" value={value} checked={kind === value} onChange={() => selectKind(value)}/><span className="choice-icon"><data.icon size={20} aria-hidden="true"/></span><span className="choice-copy"><strong>{data.title}</strong><small>{data.detail}</small></span></label>)}</div>
                  <div className="type-selection">
                    <small role="status">{kindOverride ? `Selected manually: ${kinds[kindOverride].title}` : inferredKind ? `Detected from brief: ${kinds[inferredKind].title}` : 'Describe a Booking or Inventory CRUD web app, or select its type above.'}</small>
                    {kindOverride && <button type="button" className="text-button" onClick={() => selectKind(null)}>Use auto-detection</button>}
                  </div>
                </fieldset>
                <div className="label-row"><label htmlFor="brief">Project brief</label><button type="button" className="text-button" disabled={busy} onClick={() => { updateBrief(kinds[kind ?? 'booking'].example); clearEnhancement(); setBriefAnswers([]) }}>Use example</button></div>
                <textarea id="brief" placeholder="Describe your users, what they need to do, and any important rules…" value={brief} maxLength={5000} onChange={event => updateBrief(event.target.value)} rows="5" disabled={busy} required/>
                <div className="count">{brief.length.toLocaleString()} / 5,000</div>
                <div className="enhance-tools">
                  <button type="button" className="secondary" disabled={busy || !brief.trim() || !kind} onClick={getEnhancement}>{enhancing ? 'Enhancing…' : 'Enhance'}</button>
                  <small>Optional. Sends this brief to an external AI service for a rewrite and feature suggestions.</small>
                </div>
                <label className="agreement-toggle">
                  <input type="checkbox" checked={agreementCheck} disabled={busy} onChange={event => setAgreementCheck(event.target.checked)}/>
                  <span>Check agreement across five interpretations<small>Sends this brief to an external AI service on extraction. Low agreement can trigger a clarification.</small></span>
                </label>
                {enhancement && <fieldset className="enhancement-fieldset" disabled={busy}><EnhancementReview key={enhancementVersion} result={enhancement} selected={selectedFeatures}
                  onApply={applyRewrittenBrief}
                  onAddAnswers={addBriefAnswers}
                  onToggle={index => setSelectedFeatures(items => items.includes(index) ? items.filter(item => item !== index) : [...items, index])}
                /></fieldset>}
              </>}
              {question && <>
                <div className="section-label"><CircleHelp size={18}/> {question.id} · {project.requirements.filter(row => row.status === 'needs_clarification').length} open</div>
                <h2>{question.question}</h2>
                <p>{question.text}</p>
                {question.agreement && <p>{question.agreement.matches} of {question.agreement.total} interpretations matched this requirement.</p>}
                <div className="answers">{question.options.map(option => <button key={option} type="button" aria-pressed={answer === option} className={answer === option ? 'option selected' : 'option'} onClick={() => setAnswer(option)}>{option}<ChevronRight size={16}/></button>)}</div>
                <label htmlFor="answer">Your answer</label><textarea id="answer" value={answer} maxLength={5000} rows="3" placeholder="Choose an option or enter your own answer" onChange={event => setAnswer(event.target.value)} required/>
              </>}
              {(step === 2 || step === 3) && <div className="requirements">
                {step === 2 && <div className="review-agreement">
                  <button type="button" className="secondary" disabled={busy || invalidDraft} onClick={checkDraftAgreement}>
                    {checkingAgreement ? 'Checking agreement…' : 'Check agreement'}
                  </button>
                  <small>Sends the saved brief to an external AI service. Your edits are saved, and low agreement can send extracted requirements back to clarification.</small>
                </div>}
                {(step === 2 ? draft : project.requirements).map((row, index) => <div className="requirement" key={row.key ?? row.id}>
                  <div className="row-heading"><span className="req-id">{row.id ?? 'New'}</span><span>{status[row.status]}{row.agreement && ` · ${row.agreement.matches}/${row.agreement.total} matches`}</span>{step === 2 && <button className="icon-button" type="button" disabled={busy} aria-label={'Remove requirement ' + (index + 1)} onClick={() => setDraft(items => items.filter(item => item.key !== row.key))}><Trash2 size={16}/></button>}</div>
                  {step === 2 ? <><textarea aria-label={'Requirement ' + (index + 1)} rows="2" readOnly={busy} required maxLength={5000} value={row.text} onChange={event => setDraft(items => items.map(item => item.key === row.key ? { ...item, text: event.target.value } : item))}/>{row.status === 'assumed' && <small>Assumed · verify before confirming</small>}</> : <><p>{row.text}</p><small>{status[row.status]}</small></>}
                </div>)}
                {step === 2 && <button type="button" className="secondary" disabled={busy || draft.length >= 50} onClick={() => setDraft(items => [...items, { key: crypto.randomUUID(), text: '' }])}><Plus size={17}/> Add requirement</button>}
                {step === 2 && suggestions.length > 0 && <section className="suggestions" aria-labelledby="suggestion-heading">
                  <h2 id="suggestion-heading">Suggested requirements</h2>
                  <p>Based on your brief. Add the ones you want in your project.</p>
                  <ul>{suggestions.map(text => <li key={text}><span>{text}</span><button type="button" className="secondary" aria-label={'Add suggestion: ' + text} disabled={busy || draft.length >= 50} onClick={() => setDraft(items => [...items, { key: crypto.randomUUID(), text, suggestion: text }])}><Plus size={16} aria-hidden="true"/> Add</button></li>)}</ul>
                </section>}
              </div>}
              {step === 4 && <Architecture key={project.id} project={project} busy={busy}
                onValidate={() => perform(progress => api('/' + project.id + '/validate', { revision: project.revision }, progress))}
                onRebuild={() => perform(progress => api('/' + project.id + '/design', { revision: project.revision }, progress))}/>}
              {step < 4 && <div className="actions"><button className="primary" disabled={busy || (step === 0 && (!brief.trim() || !kind)) || (step === 1 && !answer.trim()) || (step === 2 && invalidDraft)}>{busy && !checkingAgreement ? 'Saving…' : ['Extract requirements', 'Save answer', 'Confirm requirements', 'Generate architecture'][step]}<ArrowRight size={17}/></button></div>}
            </form>
          </section>
          <aside className="details" aria-label="Workflow details">
            {(busy || progressLog.length > 0) && <section className="card mini live-progress"><h2><Activity size={19}/> {busy ? 'Live progress' : 'Last run progress'}</h2>
              {progressLog.length ? <ol>{progressLog.map((message, index) => <li key={index}>{message}</li>)}</ol> : <p>Starting…</p>}
            </section>}
            <section className="card mini"><h2><Activity size={19}/> Project activity</h2>
              {project ? <ul className="timeline" aria-live="polite">{project.events.map((event, index) => <li key={index}><i/><div>{event.message}<small><time dateTime={event.at}>{new Date(event.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time></small></div></li>)}</ul> : <p>Activity will appear here after you submit a brief.</p>}
            </section>
            <section className="card mini"><h2>How extraction works</h2><p>The local agent splits your brief into requirements and flags vague terms, such as “quickly” or “low stock” without a threshold.</p></section>
            {project?.agreement_metrics?.samples && <section className="card mini"><h2>Agreement comparison</h2>
              <p>Single sample: {project.agreement_metrics.single_sample_matches}/{project.agreement_metrics.reference_count} matched</p>
              <p>Five-sample threshold: {project.agreement_metrics.consensus_matches}/{project.agreement_metrics.reference_count} matched</p>
              <p>Clarification answers: {project.clarifications?.length ?? 0}</p>
            </section>}
          </aside>
        </div>
      </div>
    </main>
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
