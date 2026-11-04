export function dryerCycle(states, formatTime) {
  const state = (id) => states[id]?.state ?? 'unavailable';
  const number = (id) => {
    const value = state(id);
    const parsed = Number(value);
    return value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const humanize = (value) => value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()).replace(/\beco\b/gi, 'Eco');
  const validText = (value) => !['unknown', 'unavailable', 'no_program', 'not_running', ''].includes(value);
  const duration = (minutes) => {
    const total = Math.ceil(minutes);
    return total >= 60 ? `${Math.floor(total / 60)}h${total % 60 ? ` ${total % 60}m` : ''}` : `${total}m`;
  };
  const time = (id) => {
    const value = state(id);
    return Number.isFinite(Date.parse(value)) ? escape(formatTime(value)) : 'Not available';
  };
  const dryer = state('sensor.tumble_dryer');
  const phase = state('sensor.tumble_dryer_programme_phase');
  const programme = state('sensor.tumble_dryer_programme');
  const elapsed = number('sensor.tumble_dryer_elapsed_time');
  const remaining = number('sensor.tumble_dryer_remaining_time');
  const startIn = number('sensor.tumble_dryer_start_in');
  const offline = ['unavailable', 'unknown', 'not_connected'].includes(dryer);
  const fault = !offline && (['failure', 'service'].includes(dryer) || state('binary_sensor.tumble_dryer_problem') === 'on');
  const running = dryer === 'in_use';
  const paused = dryer === 'pause';
  const complete = !offline && !fault && (dryer === 'program_ended' || (running && ['anti_crease', 'finished'].includes(phase)));
  const active = !offline && !fault && !complete && (running || paused);
  const scheduled = ['waiting_to_start', 'programmed', 'reserved'].includes(dryer);
  const interrupted = dryer === 'program_interrupted';
  const idle = ['idle', 'off', 'on'].includes(dryer);
  const total = elapsed !== null && remaining !== null ? elapsed + remaining : 0;
  const percent = complete ? 100 : active && total > 0 ? Math.min(99, Math.max(0, Math.round(100 * elapsed / total))) : null;
  const status = offline ? 'Offline' : fault ? 'Check dryer' : complete ? 'Complete' : paused ? 'Paused' : running ? 'Running' : scheduled ? 'Scheduled' : interrupted ? 'Interrupted' : idle ? 'Standby' : 'Status unknown';
  const accent = fault || interrupted ? 'var(--error-color, #ef9a9a)' : offline || idle ? 'var(--secondary-text-color)' : complete ? 'var(--success-color, #81c784)' : 'var(--primary-color, #d4bb8b)';
  const headline = offline ? 'Unavailable' : fault ? 'Needs attention' : complete ? 'Ready to unload' : active ? remaining === null ? 'Time unavailable' : remaining === 0 ? 'Finishing' : duration(remaining) : scheduled ? startIn !== null && startIn > 0 ? duration(startIn * 60) : 'Waiting to start' : interrupted ? 'Cycle interrupted' : idle ? 'Ready for a load' : 'Status unavailable';
  const caption = offline ? 'Waiting for the dryer to reconnect' : fault ? 'Check the appliance for details' : complete ? phase === 'anti_crease' ? 'Anti-crease is keeping things fresh' : 'Your laundry is ready' : active ? remaining === null ? 'Waiting for the next estimate' : remaining === 0 ? 'Waiting for the cycle to finish' : paused ? 'remaining · cycle paused' : 'estimated remaining' : scheduled ? 'until the scheduled start' : interrupted ? 'Check the dryer before restarting' : idle ? 'No cycle running' : 'Waiting for a recognised status';
  const details = (active || complete || scheduled) && !fault && !offline
    ? [programme, active && !paused ? phase : null].filter((value) => value && validText(value)).map(humanize).join(' · ')
    : 'Tumble dryer · Utility';
  const progressLabel = complete ? 'Cycle complete' : percent !== null ? 'Estimated progress' : active ? 'Progress unavailable' : scheduled ? 'Cycle has not started' : 'No active progress';
  const elapsedLabel = active && elapsed !== null ? `${duration(elapsed)} elapsed` : complete ? 'Ready to unload' : 'Updates with the dryer';
  const valueAttribute = percent === null ? '' : ` aria-valuenow="${percent}"`;
  const progressText = percent === null ? progressLabel : `${percent}% ${complete ? 'complete' : 'estimated complete'}`;
  const startLabel = active || complete ? 'Started' : 'Start';
  const finishLabel = complete ? 'Status' : paused ? 'Finish estimate' : 'Estimated finish';
  const startValue = active || complete ? time('sensor.tumble_dryer_start') : 'Not started';
  const finishValue = complete ? 'Complete' : paused ? 'On hold' : active ? time('sensor.tumble_dryer_finish') : 'Not available';
  return {
    percent,
    status,
    accent,
    icon: offline ? 'mdi:tumble-dryer-off' : fault ? 'mdi:alert-circle-outline' : complete ? 'mdi:check-circle-outline' : 'mdi:tumble-dryer',
    summary: `<div class="headline${active && remaining !== null && remaining > 0 ? ' countdown' : ''}">${escape(headline)}</div><div class="caption">${escape(caption)}</div><div class="programme">${escape(details)}</div>`,
    progress: `<div class="progress-labels"><span>${escape(progressLabel)}</span><strong>${percent === null ? '' : `${percent}%`}</strong></div><div class="track" role="progressbar" aria-label="Tumble dryer cycle progress" aria-valuemin="0" aria-valuemax="100"${valueAttribute} aria-valuetext="${escape(progressText)}"><div class="fill" style="width:${percent ?? 0}%"></div></div><div class="elapsed">${escape(elapsedLabel)}</div>`,
    timing: `<div class="time-cell"><span>${startLabel}</span><strong>${startValue}</strong></div><div class="time-cell"><span>${finishLabel}</span><strong>${finishValue}</strong></div>`,
  };
}

export default {
  type: 'custom:button-card',
  entity: 'sensor.tumble_dryer',
  name: 'Tumble dryer',
  icon: '[[[ return variables.cycle.icon; ]]]',
  section_mode: true,
  grid_options: { columns: 12, rows: 'auto' },
  show_state: false,
  tap_action: { action: 'more-info' },
  hold_action: { action: 'none' },
  double_tap_action: { action: 'none' },
  variables: {
    cycle: `[[[ return (${dryerCycle.toString()})(states, helpers.formatTime); ]]]`,
  },
  custom_fields: {
    badge: '[[[ return variables.cycle.status; ]]]',
    summary: '[[[ return variables.cycle.summary; ]]]',
    progress: '[[[ return variables.cycle.progress; ]]]',
    timing: '[[[ return variables.cycle.timing; ]]]',
  },
  styles: {
    card: [
      { '--dryer-accent': '[[[ return variables.cycle.accent; ]]]' },
      { padding: '24px' },
      { 'border-radius': 'var(--ha-card-border-radius, 24px)' },
      { border: '1px solid var(--divider-color)' },
      { background: 'linear-gradient(135deg, color-mix(in srgb, var(--dryer-accent) 7%, transparent), transparent 65%), var(--ha-card-background, var(--card-background-color))' },
      { 'box-shadow': 'var(--ha-card-box-shadow, none)' },
      { 'text-align': 'left' },
      { cursor: 'pointer' },
    ],
    grid: [
      { 'grid-template-areas': '"i n badge" "summary summary summary" "progress progress progress" "timing timing timing"' },
      { 'grid-template-columns': '44px minmax(0, 1fr) auto' },
      { 'grid-template-rows': '44px auto auto auto' },
      { 'column-gap': '12px' },
      { 'row-gap': '24px' },
    ],
    img_cell: [
      { width: '44px' },
      { height: '44px' },
      { 'border-radius': '15px' },
      { background: 'color-mix(in srgb, var(--dryer-accent) 14%, transparent)' },
    ],
    icon: [{ width: '26px' }, { color: 'var(--dryer-accent)' }],
    name: [
      { 'justify-self': 'start' },
      { 'font-size': '17px' },
      { 'font-weight': '600' },
      { 'white-space': 'normal' },
      { 'text-align': 'left' },
    ],
    custom_fields: {
      badge: [
        { padding: '6px 10px' },
        { 'border-radius': '999px' },
        { 'font-size': '11px' },
        { 'font-weight': '600' },
        { color: 'var(--dryer-accent)' },
        { background: 'color-mix(in srgb, var(--dryer-accent) 12%, transparent)' },
      ],
      summary: [{ 'text-align': 'left' }, { 'white-space': 'normal' }, { 'min-width': '0' }],
      progress: [{ 'text-align': 'left' }, { 'white-space': 'normal' }, { 'min-width': '0' }],
      timing: [
        { display: 'grid' },
        { 'grid-template-columns': '1fr 1fr' },
        { gap: '16px' },
        { 'border-top': '1px solid var(--divider-color)' },
        { 'padding-top': '18px' },
        { 'text-align': 'left' },
        { 'white-space': 'normal' },
      ],
    },
  },
  extra_styles: `
    .headline { color: var(--primary-text-color); font-size: 27px; font-weight: 600; letter-spacing: -0.7px; line-height: 1.2; }
    .countdown { font-size: 38px; font-variant-numeric: tabular-nums; }
    .caption { margin-top: 6px; color: var(--secondary-text-color); font-size: 13px; line-height: 1.5; }
    .programme { margin-top: 16px; color: var(--primary-text-color); font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
    .progress-labels { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 10px; color: var(--secondary-text-color); font-size: 12px; }
    .progress-labels strong { color: var(--dryer-accent); font-size: 14px; font-variant-numeric: tabular-nums; }
    .track { height: 10px; overflow: hidden; border-radius: 999px; background: color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
    .fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--dryer-accent), color-mix(in srgb, var(--dryer-accent) 75%, white)); transition: width 600ms ease; }
    .elapsed { margin-top: 9px; color: var(--secondary-text-color); font-size: 11px; }
    .time-cell { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .time-cell span { color: var(--secondary-text-color); font-size: 11px; }
    .time-cell strong { color: var(--primary-text-color); font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums; }
    @media (prefers-reduced-motion: reduce) { .fill { transition: none; } }
    #card:focus-visible { outline: 2px solid var(--dryer-accent); outline-offset: -3px; }
  `,
};
