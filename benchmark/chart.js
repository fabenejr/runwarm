// Draws a grouped bar chart (SVG) from benchmark/run.js results, one group per
// framework and one bar per execution mode. Usage:
//   node benchmark/chart.js --metric wall --title "..." --out docs/assets/x.svg results/*.json
// --modes keeps only the listed execution modes. --sections splits the result files,
// in order, into titled blocks, such as "GitHub Actions:3|Local machine:3". --compare
// pooled:instanced prints, next to each instanced bar, its change from the pooled bar.
import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'

const metrics = {
  wall: { label: 'Median wall time', unit: 's', value: summary => summary.medianWallMs / 1000 },
  cpu: { label: 'Median CPU time', unit: 's', value: summary => summary.resources?.medianCpuSeconds },
  memory: {
    label: 'Median peak memory',
    unit: 'MiB',
    value: summary => summary.resources && (summary.resources.medianPeakTreeMemoryKiB ?? summary.resources.medianPeakTreePssKiB) / 1024,
  },
  // Only the RunWarm application workers, so it is measured for pooled modes.
  'app-memory': {
    label: 'Median peak memory of application processes',
    unit: 'MiB',
    value: summary => summary.resources && summary.resources.medianPeakAppMemoryKiB / 1024,
  },
}
// Colour follows the mode in every chart. Validated as a categorical set in
// light and dark mode (all pairs, CVD and normal vision).
const allModes = [
  { id: 'per-case', label: 'New app per case', light: '#00b894', dark: '#00a888' },
  { id: 'per-file', label: 'New app per file', light: '#f47230', dark: '#e76624' },
  { id: 'pooled', label: 'RunWarm pool', light: '#257de0', dark: '#338ced' },
  { id: 'instanced', label: 'RunWarm instances', light: '#9a5bd9', dark: '#a874ea' },
]

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    metric: { type: 'string', default: 'wall' },
    title: { type: 'string' },
    subtitle: { type: 'string', default: '' },
    out: { type: 'string' },
    modes: { type: 'string' },
    sections: { type: 'string' },
    compare: { type: 'string' },
  },
})
const metric = metrics[values.metric]
if (!metric) throw new Error('Unknown --metric ' + values.metric + '. Expected ' + Object.keys(metrics).join(', '))
if (!values.title || !values.out || positionals.length === 0) {
  throw new Error('Usage: node benchmark/chart.js --metric wall --title <title> --out <file.svg> <results.json...>')
}

const escape = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
const results = await Promise.all(positionals.map(async file => JSON.parse(await readFile(file, 'utf8'))))
// Only the modes every result measured, such as per-case and pooled for the stress suite.
const wanted = values.modes?.split(',')
const modes = allModes.filter(mode => (!wanted || wanted.includes(mode.id))
  && results.every(result => result.summary.some(summary => summary.mode === mode.id)))
if (modes.length === 0) throw new Error('The result files share no execution mode')
const [baseMode, comparedMode] = values.compare?.split(':') ?? []
const groups = results.map(result => {
  const bars = modes.map(mode => {
    const value = metric.value(result.summary.find(summary => summary.mode === mode.id))
    if (typeof value !== 'number') throw new Error(values.metric + ' is missing for ' + result.framework.name + ' ' + mode.id)
    return { mode, value }
  })
  const base = bars.find(item => item.mode.id === baseMode)
  for (const item of bars) {
    if (base && item.mode.id === comparedMode) item.change = item.value / base.value - 1
  }
  return { name: result.framework.name + ' ' + result.framework.version, bars }
})
// Without --sections every group belongs to one untitled block.
const sections = []
let next = 0
for (const spec of values.sections?.split('|') ?? [':' + groups.length]) {
  const split = spec.lastIndexOf(':')
  const count = Number(spec.slice(split + 1))
  sections.push({ title: spec.slice(0, split), groups: groups.slice(next, next + count) })
  next += count
}
if (next !== groups.length || sections.some(section => section.groups.length === 0)) {
  throw new Error('--sections must cover every result file, in order')
}

const width = 760
const left = 150
const right = values.compare ? 110 : 70
const barHeight = 16
const barGap = 2
const groupGap = 22
const sectionTitleHeight = 30
const sectionGap = 18
const top = 96
const plotWidth = width - left - right
const groupHeight = modes.length * barHeight + (modes.length - 1) * barGap
const blockHeight = section => (section.title ? sectionTitleHeight : 0)
  + section.groups.length * groupHeight + (section.groups.length - 1) * groupGap
const height = top + sections.reduce((total, section) => total + blockHeight(section), 0)
  + (sections.length - 1) * sectionGap + 44
const max = Math.max(...groups.flatMap(group => group.bars.map(bar => bar.value)))
// The smallest 1, 2 or 5 times a power of ten that needs at most 6 grid steps.
const magnitude = 10 ** Math.floor(Math.log10(max / 6))
const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(candidate => max / candidate <= 6)
const axisMax = Math.ceil(max / step) * step
const x = value => left + (value / axisMax) * plotWidth
const format = value => value.toFixed(value >= 100 ? 0 : 1) + ' ' + metric.unit
const formatChange = change => (change > 0 ? '+' : change < 0 ? '−' : '±') + Math.abs(Math.round(change * 100)) + '%'

// A bar whose right end is rounded and whose baseline end is square.
function bar(x0, y, w, h, fill) {
  const r = Math.min(4, w / 2, h / 2)
  return `<path class="${fill}" d="M${x0} ${y}h${w - r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - r}z"/>`
}

const parts = []
const ticks = []
for (let value = 0; value <= axisMax + 1e-9; value += step) ticks.push(value)
const plotBottom = height - 44
for (const value of ticks) {
  parts.push(`<text class="tick" x="${x(value)}" y="${plotBottom + 18}" text-anchor="middle">${escape(+value.toFixed(6) + ' ' + metric.unit)}</text>`)
}
let y = top
for (const section of sections) {
  if (section.title) {
    parts.push(`<text class="section" x="24" y="${y + 14}">${escape(section.title)}</text>`)
    y += sectionTitleHeight
  }
  // Grid lines stop at each block, so they never run through a section title.
  const blockTop = y - 8
  const blockBottom = y + blockHeight({ ...section, title: '' }) + 8
  for (const value of ticks) {
    parts.push(`<line class="grid" x1="${x(value)}" x2="${x(value)}" y1="${blockTop}" y2="${blockBottom}"/>`)
  }
  parts.push(`<line class="axis" x1="${left}" x2="${left}" y1="${blockTop}" y2="${blockBottom}"/>`)
  for (const group of section.groups) {
    parts.push(`<text class="group" x="${left - 12}" y="${y + groupHeight / 2 + 5}" text-anchor="end">${escape(group.name)}</text>`)
    for (const { mode, value, change } of group.bars) {
      const w = Math.max(1, x(value) - left)
      const changeText = change === undefined ? '' : ' (' + formatChange(change) + ' vs ' + baseLabel() + ')'
      parts.push(`<g><title>${escape(group.name + ', ' + mode.label + ': ' + format(value) + changeText)}</title>`
        + bar(left, y, w, barHeight, mode.id) + '</g>')
      const delta = change === undefined ? '' : ` <tspan class="delta">(${escape(formatChange(change))})</tspan>`
      parts.push(`<text class="value" x="${left + w + 6}" y="${y + barHeight - 4}">${escape(format(value))}${delta}</text>`)
      y += barHeight + barGap
    }
    y += groupGap - barGap
  }
  y += sectionGap - groupGap
}

function baseLabel() {
  return allModes.find(mode => mode.id === baseMode).label
}

let legendX = 24
const legend = modes.map(mode => {
  const item = `<rect class="${mode.id}" x="${legendX}" y="62" width="12" height="12" rx="3"/>`
    + `<text class="legend" x="${legendX + 18}" y="72">${escape(mode.label)}</text>`
  legendX += 18 + mode.label.length * 7.4 + 24
  return item
})

const modeStyles = scheme => modes.map(mode => `.${mode.id}{fill:${mode[scheme]}}`).join('')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">${escape(values.title)}</title>
<desc id="desc">${escape(groups.map(group => group.name + ': ' + group.bars.map(({ mode, value }) => mode.label + ' ' + format(value)).join(', ')).join('. '))}</desc>
<style>
text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;fill:#191919}
.bg{fill:#ffffff}.title{font-size:17px;font-weight:600}.subtitle,.tick{font-size:12px;fill:#666666}
.group{font-size:13px;font-weight:600}.value,.legend{font-size:12px}
.section{font-size:14px;font-weight:600}.delta{font-weight:700}
.grid{stroke:#e5e5e5;stroke-width:1}.axis{stroke:#9c9c9c;stroke-width:1}
${modeStyles('light')}
@media (prefers-color-scheme: dark){
text{fill:#efefef}.bg{fill:#191919}.subtitle,.tick{fill:#9c9c9c}.grid{stroke:#333333}.axis{stroke:#666666}
${modeStyles('dark')}
}
</style>
<rect class="bg" width="${width}" height="${height}" rx="8"/>
<text class="title" x="24" y="32">${escape(values.title)}</text>
<text class="subtitle" x="24" y="51">${escape(values.subtitle)}</text>
${legend.join('\n')}
${parts.join('\n')}
</svg>
`
await writeFile(values.out, svg)
