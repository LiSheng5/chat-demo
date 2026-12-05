import clsx from 'clsx'
import type { ButtonHTMLAttributes } from 'react'
import styles from './Switch.module.css'

/** 开关：role="switch" 的按钮实现，样式全部取自主题变量 */
export const Switch = ({
  checked,
  className,
  onChange,
  ...props
}: {
  checked: boolean
  onChange: (checked: boolean) => void
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'value'>) => (
  <button
    type="button"
    {...props}
    role="switch"
    aria-checked={checked}
    className={clsx(styles.switch, checked && styles.checked, className)}
    onClick={() => onChange(!checked)}
  >
    <span className={styles.thumb} />
  </button>
)
