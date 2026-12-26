import { APP_BRAND_NAME } from '../../lib/appBrand'
import { getPublicAssetUrl } from '../../lib/publicAsset'

interface SettingsAboutTabProps {
  description: string
  descriptionExpanded: boolean
  onToggleDescription: () => void
}

export default function SettingsAboutTab({
  description,
  descriptionExpanded,
  onToggleDescription,
}: SettingsAboutTabProps) {
  return (
    <div className="flex h-full min-h-[300px] flex-col items-center overflow-y-auto px-6 py-6">
      <div className="mb-4 flex h-[88px] w-[88px] items-center justify-center rounded-3xl bg-[var(--surface-solid)] p-1.5 shadow-[var(--shadow-panel)]">
        <img
          src={getPublicAssetUrl('pwa-icon.png')}
          alt={`${APP_BRAND_NAME} Logo`}
          className="h-full w-full rounded-[1.25rem] object-cover"
        />
      </div>
      <h4 className="text-lg font-bold tracking-tight text-[var(--text-1)]">{APP_BRAND_NAME}</h4>
      <button
        type="button"
        title={description}
        onClick={onToggleDescription}
        className="group mt-2.5 max-w-[460px] rounded-2xl px-3.5 py-2 text-center transition hover:bg-[var(--surface-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
        aria-expanded={descriptionExpanded}
      >
        <span
          className="block text-[13px] leading-relaxed text-[var(--text-2)]"
          style={
            descriptionExpanded
              ? undefined
              : {
                  display: '-webkit-box',
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: 2,
                  overflow: 'hidden',
                }
          }
        >
          {description}
        </span>
        <span className="mt-1 block text-[11px] font-semibold text-[var(--accent)] opacity-0 transition group-hover:opacity-100 group-focus:opacity-100">
          {descriptionExpanded ? '收起介绍' : '查看完整介绍'}
        </span>
      </button>
    </div>
  )
}
