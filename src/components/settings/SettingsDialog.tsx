import clsx from 'clsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  IconDarkOutline16,
  IconDataOutline16,
  IconDownloadOutline16,
  IconFollowsystemOutline16,
  IconLightOutline16,
  IconLoadingOutline16,
  IconSettingsOutline16,
  IconThinkOutline16,
  IconUploadOutline14,
} from '../base/icons.js'
import {
  BackupError,
  clearHistory,
  exportHistory,
  importHistory,
} from '../../services/chat/backup.js'
import * as db from '../../services/chat/db.js'
import { useIsMobile } from '../../app/viewport.js'
import { useChatStore } from '../../services/chat/store.js'
import {
  afterMemoryWrite,
  ensureMemoryLoaded,
  reloadMemory,
  useMemory,
} from '../../services/memory/store.js'
import { regionCodes, getRegionName, provinces } from '../../services/location.js'
import {
  isChineseBrowser,
  setLocale,
  setLocation,
  setMemoryEnabled,
  setMemorySensitive,
  setThemePreference,
  setTtsVoice,
  useSettings,
  type ThemePreference,
} from '../../services/settings.js'
import { useTranslate, type TranslationKey, type TranslationMessage } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { Switch } from '../base/Switch.js'
import { showToast } from '../base/toastState.js'
import { ApiKeyConfirm, ApiKeyField, useApiKeyEditor } from './ApiKeyField.js'
import { closeSettings, useSettingsDialog, type SettingsSection } from './settingsDialogState.js'
import styles from './Settings.module.css'

/**
 * 设置弹窗：分「通用设置」（主题、语言、朗读音色、位置）与「数据管理」（API Key、导入、导出、删除）。
 * 桌面端为居中弹窗、左侧导航；移动端为底部弹层、导航横排在内容上方
 */
export const SettingsDialog = () => {
  const open = useSettingsDialog((state) => state.open)
  const historyImport = useHistoryImport()
  return open ? <SettingsContent historyImport={historyImport} /> : null
}

const sections: { value: SettingsSection; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'general',
    label: 'settingDialogAsideGeneralOptionLabel',
    icon: <IconSettingsOutline16 />,
  },
  { value: 'memory', label: 'memorySectionLabel', icon: <IconThinkOutline16 /> },
  { value: 'data', label: 'settingDialogAsideDataOptionLabel', icon: <IconDataOutline16 /> },
]

const SettingsContent = ({
  historyImport,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
}) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  // 打开时按调用方指定的分组选中，之后在弹窗内切换
  const [section, setSection] = useState(() => useSettingsDialog.getState().section)
  // 切换分组不丢失正在输入的 API Key
  const apiKeyEditor = useApiKeyEditor()
  const historyDelete = useHistoryDelete()
  const replacingHistory = useChatStore((state) => state.importingHistory)
  const historyBusy = historyImport.busy || historyDelete.busy || replacingHistory
  return (
    <>
      <Modal
        title={t('settings')}
        closable
        className={styles.dialog}
        mainClassName={styles.dialogMain}
        onClose={() => {
          if (!historyDelete.busy) {
            historyImport.dismiss()
            closeSettings()
          }
        }}
      >
        <div role="tablist" className={styles.navigation}>
          {sections.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={section === item.value}
              className={clsx(styles.navItem, section === item.value && styles.navItemActive)}
              onClick={() => setSection(item.value)}
            >
              {item.icon}
              {t(item.label)}
            </button>
          ))}
        </div>
        <div role="tabpanel" className={styles.content}>
          {section === 'general' ? (
            <>
              <ThemeSetting />
              <LocaleSetting />
              <TtsVoiceSetting />
              <LocationSetting />
            </>
          ) : section === 'memory' ? (
            <MemorySettings />
          ) : (
            <>
              <ApiKeyField editor={apiKeyEditor} />
              <ImportHistory historyImport={historyImport} disabled={historyBusy} />
              <ExportHistory disabled={historyBusy} />
              <SettingCell
                label={t('deleteAllSessions')}
                status={null}
                action={
                  <Button
                    variant="dangerOutlined"
                    size="m"
                    className={styles.cellButton}
                    disabled={historyBusy}
                    onClick={historyDelete.open}
                  >
                    {t('delete')}
                  </Button>
                }
              />
              {isMobile ? <ApiKeyConfirm editor={apiKeyEditor} /> : null}
            </>
          )}
        </div>
      </Modal>
      {historyImport.file ? <ImportConfirm historyImport={historyImport} /> : null}
      {historyDelete.opened ? <DeleteAllConfirm historyDelete={historyDelete} /> : null}
    </>
  )
}

/** 删除确认保留在设置之上；失败可重试，成功只关闭确认弹窗。 */
const DeleteAllConfirm = ({
  historyDelete,
}: {
  historyDelete: ReturnType<typeof useHistoryDelete>
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('deleteAllSessionsModalTitle')}
      className={styles.deleteConfirm}
      onClose={historyDelete.cancel}
      footer={
        <div className={styles.deleteActions} aria-busy={historyDelete.busy}>
          <Button
            variant="outlined"
            autoFocus
            disabled={historyDelete.busy}
            onClick={historyDelete.cancel}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={historyDelete.busy}
            onClick={() => void historyDelete.confirm()}
          >
            {t(historyDelete.busy ? 'historyDeleting' : 'deleteAllSessions')}
          </Button>
        </div>
      }
    >
      {t('deleteAllSessionsModalDescription')}
    </Modal>
  )
}

const useHistoryDelete = () => {
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const deleting = useRef(false)

  const confirm = async () => {
    if (deleting.current) {
      return
    }
    deleting.current = true
    setBusy(true)
    try {
      await clearHistory()
      setOpened(false)
      showToast({ key: 'historyDeleted' })
    } catch {
      showToast({ key: 'historyDeleteFailed', type: 'error' })
    } finally {
      deleting.current = false
      setBusy(false)
    }
  }

  return {
    opened,
    busy,
    open: () => setOpened(true),
    cancel: () => {
      if (!deleting.current) {
        setOpened(false)
      }
    },
    confirm,
  }
}

const LocationSetting = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const location = useSettings((state) => state.location)
  const province =
    location?.region === 'CN'
      ? provinces.find((item) => item.code === location.province)
      : undefined

  return (
    <SettingCell
      label={t('settingsLocation')}
      status={null}
      className={styles.locationCell}
      action={
        <div className={styles.locationSelectors}>
          {isChineseBrowser() ? (
            <>
              <Select
                ariaLabel={t('settingsLocationProvince')}
                className={styles.provinceSelect}
                value={province?.code ?? ''}
                placeholder={t('settingsLocationProvince')}
                options={provinces.map((item) => ({ value: item.code, label: item.name }))}
                onChange={(value) => {
                  if (value !== province?.code) {
                    setLocation({ region: 'CN', province: value })
                  }
                }}
              />
              <Select
                ariaLabel={t('settingsLocationCity')}
                className={styles.citySelect}
                value={province ? (location?.city ?? '') : ''}
                disabled={!province?.cities.length}
                placeholder={t('settingsLocationCity')}
                options={
                  province?.cities.map((item) => ({ value: item.code, label: item.name })) ?? []
                }
                onChange={(value) => {
                  if (province) {
                    setLocation({ region: 'CN', province: province.code, city: value })
                  }
                }}
              />
            </>
          ) : (
            <Select
              ariaLabel={t('settingsLocationRegion')}
              className={styles.regionSelect}
              value={location?.region ?? ''}
              placeholder={t('settingsLocationRegion')}
              options={regionCodes
                .map((code) => ({ value: code, label: getRegionName(code, locale) }))
                .sort((a, b) => a.label.localeCompare(b.label, locale))}
              onChange={(value) => setLocation({ region: value })}
            />
          )}
        </div>
      }
    />
  )
}

const LocaleSetting = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  return (
    <SettingCell
      label={t('settingsLocalePreference')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsLocalePreference')}
          value={locale}
          options={[
            { value: 'zh-CN', label: t('settingsLocaleZhCN'), lang: 'zh-CN' },
            { value: 'en-US', label: t('settingsLocaleEnUS'), lang: 'en' },
          ]}
          onChange={setLocale}
        />
      }
    />
  )
}

/** 朗读音色：stella（海星，女声）/ tide（暗潮，男声） */
const TtsVoiceSetting = () => {
  const t = useTranslate()
  const ttsVoice = useSettings((state) => state.ttsVoice)
  return (
    <SettingCell
      label={t('settingsTtsVoice')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsTtsVoice')}
          value={ttsVoice}
          options={[
            { value: 'stella', label: t('settingsTtsVoiceStella') },
            { value: 'tide', label: t('settingsTtsVoiceTide') },
          ]}
          onChange={setTtsVoice}
        />
      }
    />
  )
}

/** 覆盖导入的二次确认，叠在设置弹窗上 */
const ImportConfirm = ({
  historyImport,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('historyImportConfirmTitle')}
      className={styles.importConfirm}
      onClose={historyImport.cancel}
      footer={
        <>
          <Button variant="outlined" size="m" autoFocus onClick={historyImport.cancel}>
            {t('cancel')}
          </Button>
          <Button variant="dangerOutlined" size="m" onClick={() => void historyImport.confirm()}>
            {t('historyImportConfirm')}
          </Button>
        </>
      }
    >
      <div className={styles.importConfirmText}>{t('historyImportConfirmDescription')}</div>
    </Modal>
  )
}

const themeOptions: { value: ThemePreference; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'light',
    label: 'avatarMenuSettingsDialogThemeSelectLightOption',
    icon: <IconLightOutline16 />,
  },
  {
    value: 'dark',
    label: 'avatarMenuSettingsDialogThemeSelectDarkOption',
    icon: <IconDarkOutline16 />,
  },
  {
    value: 'system',
    label: 'avatarMenuSettingsDialogThemeSelectSystemOption',
    icon: <IconFollowsystemOutline16 />,
  },
]

/**
 * 主题项：标题下方浅色 / 深色 / 跟随系统三个选块。
 * 与下方语言选项连续排列。
 */
const ThemeSetting = () => {
  const t = useTranslate()
  const themePreference = useSettings((state) => state.themePreference)
  const label = t('avatarMenuSettingsDialogThemeItemLabel')
  return (
    <div className={styles.theme}>
      {label}
      <div role="radiogroup" aria-label={label} className={styles.themeOptions}>
        {themeOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={themePreference === option.value}
            className={clsx(
              styles.themeOption,
              themePreference === option.value && styles.themeOptionSelected
            )}
            onClick={() => setThemePreference(option.value)}
          >
            {option.icon}
            {t(option.label)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 */
type Status = (TranslationMessage & { error?: boolean; reason?: TranslationKey }) | null

/** 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 */
const errorStatus = (key: TranslationKey, error: unknown): Status => ({
  key,
  ...(error instanceof BackupError
    ? { reason: error.key }
    : { params: { message: error instanceof Error ? error.message : String(error) } }),
  error: true,
})

const SettingCell = ({
  label,
  description,
  status,
  action,
  className,
}: {
  label: string
  description?: string
  status: Status
  action: ReactNode
  className?: string
}) => {
  const t = useTranslate()
  return (
    <div className={clsx(styles.cell, styles.row, className)}>
      <div className={styles.text}>
        <div className={styles.label}>{label}</div>
        {status || description ? (
          <div className={clsx(styles.description, status?.error && styles.error)}>
            {status
              ? t(status.key, status.reason ? { message: t(status.reason) } : status.params)
              : description}
          </div>
        ) : null}
      </div>
      {action}
    </div>
  )
}

/** 选文件后先提示覆盖；确认后才检查文件并执行导入，任何错误都提示导入失败。 */
const useHistoryImport = () => {
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<{ processed: number; total?: number } | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const importing = useRef(false)

  const confirm = async () => {
    if (!file || importing.current) {
      return
    }
    importing.current = true
    setFile(null)
    setProgress({ processed: 0 })
    setStatus(null)
    try {
      const count = await importHistory(file, (processed, total) =>
        setProgress({ processed, total })
      )
      setStatus({ key: count === 1 ? 'historyImportedOne' : 'historyImported', params: { count } })
    } catch {
      setStatus({ key: 'historyImportFailed', error: true })
    } finally {
      importing.current = false
      setProgress(null)
    }
  }

  return {
    file,
    busy: progress !== null,
    progress,
    status,
    select: setFile,
    cancel: () => setFile(null),
    dismiss: () => {
      setFile(null)
      setStatus(null)
    },
    confirm,
  }
}

/** 导入 = 覆盖：用选中文件替换本地全部会话与附件。 */
const ImportHistory = ({
  historyImport,
  disabled,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
  disabled: boolean
}) => {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)
  const { progress } = historyImport

  return (
    <SettingCell
      className={progress ? styles.importing : undefined}
      label={t('historyImport')}
      description={t('historyImportDescription')}
      status={historyImport.status}
      action={
        <>
          <Button
            variant="outlined"
            size="m"
            className={clsx(styles.cellButton, styles.uploadButton)}
            aria-busy={historyImport.busy}
            aria-label={historyImport.busy ? t('historyImport') : undefined}
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            {progress ? (
              <IconLoadingOutline16 />
            ) : (
              <>
                <IconUploadOutline14 />
                {t('upload')}
              </>
            )}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) {
                historyImport.select(file)
              }
            }}
          />
          {progress?.total !== undefined && (
            <div className={styles.importProgress}>
              <div
                className={styles.importTrack}
                role="progressbar"
                aria-label={t('historyImport')}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.processed}
              >
                <span
                  style={{
                    width: `${progress.total ? (progress.processed / progress.total) * 100 : 0}%`,
                  }}
                />
              </div>
              <span>
                {progress.processed} / {progress.total}
              </span>
            </div>
          )}
        </>
      }
    />
  )
}

/** 将全部会话及图片导出为 ZIP 文件并下载 */
const ExportHistory = ({ disabled }: { disabled: boolean }) => {
  const t = useTranslate()
  const empty = useChatStore((state) => state.sessions.length === 0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  const onExport = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const { name, blob } = await exportHistory()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (error) {
      setStatus(errorStatus('historyExportFailed', error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingCell
      label={t('exportAllLabel')}
      description={t('historyExportDescription')}
      status={status}
      action={
        <Button
          variant="outlined"
          size="m"
          className={styles.cellButton}
          disabled={disabled || busy || empty}
          onClick={() => void onExport()}
        >
          <IconDownloadOutline16 />
          {t('exportAllDownload')}
        </Button>
      }
    />
  )
}

/** 「记忆」分组：生成记忆与敏感话题两个开关，以及记忆文件管理入口 */
const MemorySettings = () => {
  const t = useTranslate()
  const memoryEnabled = useSettings((state) => state.memoryEnabled)
  const memorySensitive = useSettings((state) => state.memorySensitive)
  const search = useSettings((state) => state.search)
  const thinking = useSettings((state) => state.thinking)
  const files = useMemory((state) => state.files)
  const [turningOff, setTurningOff] = useState(false)
  const [managing, setManaging] = useState(false)
  // 记忆只在发过请求时才会加载；进入分组先加载，关闭开关时才能判断是否已有记忆。
  useEffect(() => {
    void ensureMemoryLoaded()
  }, [])
  // 客户端工具与智能搜索同时声明时服务端要求开启思考模式，否则本次不声明记忆工具。
  const needsThinking = search && !thinking
  return (
    <>
      <SettingCell
        label={t('memoryGenerate')}
        description={
          needsThinking
            ? `${t('memoryGenerateDescription')}${t('memoryGenerateSearchHint')}`
            : t('memoryGenerateDescription')
        }
        status={null}
        action={
          <Switch
            aria-label={t('memoryGenerate')}
            checked={memoryEnabled}
            onChange={(checked) => {
              if (checked) {
                setMemoryEnabled(true)
              } else if (files.length > 0) {
                // 已有记忆时先让用户选择暂停还是重置
                setTurningOff(true)
              } else {
                setMemoryEnabled(false)
              }
            }}
          />
        }
      />
      <SettingCell
        label={t('memorySensitive')}
        description={t('memorySensitiveDescription')}
        status={null}
        action={
          <Switch
            aria-label={t('memorySensitive')}
            checked={memorySensitive}
            disabled={!memoryEnabled}
            onChange={setMemorySensitive}
          />
        }
      />
      <SettingCell
        label={t('memoryFiles')}
        description={t('memoryFilesDescription')}
        status={null}
        action={
          <Button
            variant="outlined"
            size="m"
            className={styles.cellButton}
            onClick={() => setManaging(true)}
          >
            {t('memoryManage')}
          </Button>
        }
      />
      {turningOff ? <TurnOffMemoryDialog onClose={() => setTurningOff(false)} /> : null}
      {managing ? <MemoryFilesDialog onClose={() => setManaging(false)} /> : null}
    </>
  )
}

/** 关闭记忆时选择暂停或重置；重置失败不改任何设置 */
const TurnOffMemoryDialog = ({ onClose }: { onClose: () => void }) => {
  const t = useTranslate()
  const [choice, setChoice] = useState<'pause' | 'reset'>('pause')
  const [busy, setBusy] = useState(false)

  const confirm = async () => {
    if (busy) {
      return
    }
    if (choice === 'pause') {
      setMemoryEnabled(false)
      onClose()
      return
    }
    setBusy(true)
    try {
      await db.clearMemories()
      await afterMemoryWrite()
      setMemoryEnabled(false)
      setMemorySensitive(false)
      showToast({ key: 'memoryResetDone' })
      onClose()
    } catch {
      showToast({ key: 'memoryResetFailed', type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const options = [
    { value: 'pause' as const, label: t('memoryPause'), description: t('memoryPauseDescription') },
    { value: 'reset' as const, label: t('memoryReset'), description: t('memoryResetDescription') },
  ]
  return (
    <Modal
      title={t('memoryTurnOffTitle')}
      className={styles.deleteConfirm}
      onClose={() => {
        if (!busy) {
          onClose()
        }
      }}
      footer={
        <div className={styles.deleteActions} aria-busy={busy}>
          <Button
            variant="outlined"
            autoFocus
            disabled={busy}
            onClick={() => {
              if (!busy) {
                onClose()
              }
            }}
          >
            {t('cancel')}
          </Button>
          <Button
            variant={choice === 'reset' ? 'danger' : 'primary'}
            disabled={busy}
            onClick={() => void confirm()}
          >
            {t(choice === 'reset' ? 'memoryReset' : 'memoryPause')}
          </Button>
        </div>
      }
    >
      <div role="radiogroup" aria-label={t('memoryTurnOffTitle')} className={styles.memoryOptions}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={choice === option.value}
            className={clsx(
              styles.memoryOption,
              choice === option.value && styles.memoryOptionSelected
            )}
            onClick={() => setChoice(option.value)}
          >
            <span className={styles.label}>{option.label}</span>
            <span className={styles.description}>{option.description}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}

/** 记忆文件管理：查看文件与条目、删除单条或整个文件；暂停状态下仍可查看与删除 */
const MemoryFilesDialog = ({ onClose }: { onClose: () => void }) => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const files = useMemory((state) => state.files)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [pending, setPending] = useState<{ path: string; id?: string } | null>(null)
  const [busy, setBusy] = useState(false)

  // 打开时重新读取，其他标签页的写入也会通过广播同步
  useEffect(() => {
    void reloadMemory()
  }, [])

  const confirmDelete = async () => {
    if (!pending || busy) {
      return
    }
    setBusy(true)
    try {
      if (pending.id) {
        await db.deleteMemoryLine(pending.path, pending.id)
      } else {
        await db.deleteMemoryFile(pending.path)
      }
      await afterMemoryWrite()
      setPending(null)
    } catch {
      showToast({ key: 'memoryDeleteFailed', type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal
        title={t('memoryFiles')}
        className={styles.memoryDialog}
        onClose={onClose}
        footer={
          <div className={styles.deleteActions}>
            <Button variant="outlined" autoFocus onClick={onClose}>
              {t('close')}
            </Button>
          </div>
        }
      >
        {files.length === 0 ? (
          <div className={styles.description}>{t('memoryEmpty')}</div>
        ) : (
          <div className={styles.memoryFiles}>
            {files.map((file) => (
              <div key={file.path} className={styles.memoryFile}>
                <div className={styles.memoryFileHeader}>
                  <button
                    type="button"
                    className={styles.memoryFileToggle}
                    aria-expanded={expanded === file.path}
                    onClick={() => setExpanded(expanded === file.path ? null : file.path)}
                  >
                    <span className={styles.label}>{file.path}</span>
                    <span className={styles.description}>
                      {file.description} · {t('memoryLineCount', { count: file.lines.length })} ·{' '}
                      {new Date(file.updatedAt).toLocaleString(locale)}
                    </span>
                  </button>
                  <Button
                    variant="dangerOutlined"
                    size="s"
                    onClick={() => setPending({ path: file.path })}
                  >
                    {t('memoryDeleteFile')}
                  </Button>
                </div>
                {expanded === file.path ? (
                  <div className={styles.memoryLines}>
                    {file.lines.map((line) => (
                      <div key={line.id} className={styles.memoryLine}>
                        <span className={styles.memoryLineText}>
                          {line.text}
                          {line.sensitive ? (
                            <span className={styles.memoryBadge}>{t('memorySensitiveBadge')}</span>
                          ) : null}
                        </span>
                        <Button
                          variant="dangerOutlined"
                          size="s"
                          aria-label={t('memoryDeleteLine')}
                          onClick={() => setPending({ path: file.path, id: line.id })}
                        >
                          {t('delete')}
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Modal>
      {pending ? (
        <Modal
          title={pending.id ? t('memoryDeleteLine') : t('memoryDeleteFile')}
          className={styles.deleteConfirm}
          onClose={() => {
            if (!busy) {
              setPending(null)
            }
          }}
          footer={
            <div className={styles.deleteActions} aria-busy={busy}>
              <Button
                variant="outlined"
                autoFocus
                disabled={busy}
                onClick={() => {
                  if (!busy) {
                    setPending(null)
                  }
                }}
              >
                {t('cancel')}
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => void confirmDelete()}>
                {t('delete')}
              </Button>
            </div>
          }
        >
          {pending.id
            ? t('memoryDeleteLineConfirm')
            : t('memoryDeleteFileConfirm', { path: pending.path })}
        </Modal>
      ) : null}
    </>
  )
}
