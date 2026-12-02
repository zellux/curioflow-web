import { pickLocale, type SystemLanguage } from "@/app/i18n";
import { ExternalLinkIcon } from "@/app/item-icons";

export function getClientDownloadsCopy(locale: SystemLanguage) {
  return pickLocale(locale, {
    en: {
      appStore: "Download on the App Store",
      chromeStore: "Install from the Chrome Web Store",
      kindleDownload: "Download the install pack",
      kindleRequirement: "Requires a jailbroken Kindle.",
      title: "Other clients"
    },
    "zh-Hans": {
      appStore: "在 App Store 下载",
      chromeStore: "从 Chrome 网上应用店安装",
      kindleDownload: "下载安装包",
      kindleRequirement: "需要已越狱的 Kindle。",
      title: "其他客户端"
    },
    "zh-Hant": {
      appStore: "在 App Store 下載",
      chromeStore: "從 Chrome 線上應用程式商店安裝",
      kindleDownload: "下載安裝包",
      kindleRequirement: "需要已越獄的 Kindle。",
      title: "其他用戶端"
    },
    ja: {
      appStore: "App Store からダウンロード",
      chromeStore: "Chrome ウェブストアからインストール",
      kindleDownload: "インストールパックをダウンロード",
      kindleRequirement: "脱獄済みの Kindle が必要です。",
      title: "その他のクライアント"
    },
    ko: {
      appStore: "App Store에서 다운로드",
      chromeStore: "Chrome 웹 스토어에서 설치",
      kindleDownload: "설치 패키지 다운로드",
      kindleRequirement: "탈옥된 Kindle이 필요합니다.",
      title: "기타 클라이언트"
    }
  });
}

export function ClientDownloads({ copy }: { copy: ReturnType<typeof getClientDownloadsCopy> }) {
  const downloads = [
    {
      name: "iPhone / iPad",
      label: copy.appStore,
      href: "https://apps.apple.com/app/curioflow/id6838046177"
    },
    {
      name: "Kindle",
      description: copy.kindleRequirement,
      label: copy.kindleDownload,
      href: "https://github.com/zellux/curioflow-web/releases/tag/kindle-v0.1.0"
    },
    {
      name: "Save to Curioflow",
      label: copy.chromeStore,
      href: "https://chromewebstore.google.com/detail/save-to-curioflow/pmllmlmnfbddhbkgpngnmgdphpnmbbkl"
    }
  ];

  return (
    <section className="settingsSection settingsPanelPane settingsPanelPane--clients">
      <h2 className="settingsPaneTitle">{copy.title}</h2>
      <ul className="settingsClientDownloads">
        {downloads.map(({ name, description, label, href }) => (
          <li key={name}>
            <h3 className="settingsSubsectionTitle">{name}</h3>
            {description && <p>{description}</p>}
            <a href={href} target="_blank" rel="noreferrer">
              <span>{label}</span>
              <ExternalLinkIcon size={14} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
