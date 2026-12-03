import { h } from '../dom.js';

let segId = 0;

/**
 * ラジオボタンで作るセグメント切り替え。
 * @param {{label: string, options: {value: string|number, label: string}[], value: any, onChange: (v:any)=>void, className?: string, hideLabel?: boolean}} o
 */
export function segmented({ label, options, value, onChange, className = '', hideLabel = false }) {
  const name = `seg${++segId}`;
  const group = h('div', { class: `seg ${className}`, role: 'radiogroup', 'aria-label': label },
    options.map((opt) => h('label', { class: 'seg-item' }, [
      h('input', {
        type: 'radio',
        name,
        value: String(opt.value),
        checked: opt.value === value,
        onChange: () => onChange(opt.value),
      }),
      opt.label,
    ])));
  const wrap = h('div', { class: 'field' }, [
    hideLabel ? null : h('span', { class: 'field-label', 'aria-hidden': 'true' }, [label]),
    group,
  ]);
  wrap.setValue = (v) => {
    for (const input of group.querySelectorAll('input')) input.checked = input.value === String(v);
  };
  return wrap;
}
