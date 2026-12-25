"use client";

import { useEffect, useRef, useState } from "react";
import { ensureAllReadingFontStylesheets, type ReadingFontKey } from "../reading-fonts";
import "./playground.css";

const samples = {
  混排: [
    "当我们在屏幕上阅读，眼睛在寻找什么？",
    "早上七点，我在开往海边的列车上打开了一篇长文。窗外的树影一排排掠过，车厢里很安静。读到第三段，我才发现自己已经忘记了手里的屏幕。",
    "视线回到行首的那一刻",
    "把字号从 16px 调到 20px，改变的不只有字的大小。每一行能容下的字少了，眼睛也更频繁地回到左边。",
    "我试着把这段话分别排进两栏。一栏用 Source Serif 4，另一栏用思源宋体。即使把 line-height 都设成 1.8，纸面上的深浅依然不同。",
    "一个小实验",
    "读一遍「在iPad上打开PDF，共128页」，再读一遍「在 iPad 上打开 PDF，共 128 页」。留意数字、字母和汉字交界处的空隙。",
    "列车驶出隧道，玻璃上映出我的脸。我把屏幕的亮度调低了一格，接着读了下去。"
  ],
  中文: [
    "城南的旧书店，雨天照常开门",
    "入秋以后，城南常常下雨。沿着河岸走到第二座桥，向右拐进小巷，能看见一家旧书店。门口的木牌上写着「雨天照常开门」。",
    "靠窗的那一排书",
    "店主把新收来的书平铺在窗台上，拿一块浅灰色的布，慢慢擦去书脊上的灰尘。有几本书的封面已经褪色，翻开来，墨迹却依旧清晰。",
    "我抽出一本散文集。扉页上用钢笔写着一行很小的字：“等梧桐叶落尽，我们再去一次杭州。”下面没有署名。",
    "书页之间",
    "有些句子旁边画了线，有些段落被细细圈起。读得久了，仿佛有一个人坐在对面，偶尔伸手指一指他喜欢的地方。",
    "走出书店时，雨已经停了。屋檐下积着的水，还在一滴一滴地落进青石板的缝隙里。"
  ],
  English: [
    "What the eye follows across a page",
    "On the morning train to the coast, I opened a long essay. Rows of trees slipped past the window. By the third paragraph I had forgotten about the screen in my hands.",
    "The return journey",
    "At the end of each line, the eye makes a small leap back to the left. Give it too far to travel and it may land on the very line it just finished.",
    "I set the same passage in two different faces. At 20 pixels the first looked crisp and compact. The second seemed to let a little more daylight through.",
    "A small experiment",
    "Look away from the words for a moment. Notice the shape of the paragraph, the gaps around the heading and the faint paths of white running down the page.",
    "When the train came out of the tunnel, I turned the brightness down a little and went on reading."
  ]
};

const faces = { serif: "宋体", sans: "黑体", brush: "楷体" };
const ranges = [
  ["size", "字号", 15, 28, 1, "px"],
  ["leading", "行高", 1.3, 2.2, .05, ""],
  ["tracking", "字距", -.03, .08, .005, "em"],
  ["gap", "段间距", .5, 2, .05, "em"],
  ["stroke", "描边", 0, .02, .001, "em"],
  ["title", "标题行高", 1.05, 1.55, .01, ""],
  ["width", "行宽上限", 16, 85, 1, ""]
] as const;

function preset(zh: boolean, font: ReadingFontKey) {
  return { size: !zh && font === "brush" ? 21 : 20, leading: zh ? 1.8 : 1.7,
    tracking: zh ? .01 : 0, gap: 1.1, stroke: zh && font === "serif" ? .006 : 0,
    title: zh ? 1.3 : 1.14, width: zh ? 38 : 68, weight: 400, latin: false };
}

function Choices<T extends string>({ label, items, value, change }: {
  label: string; items: T[]; value: T; change: (item: T) => void;
}) {
  return <div className="labChoices" role="group" aria-label={label}>
    {items.map(item => <button key={item} aria-pressed={value === item} onClick={() => change(item)}>{item}</button>)}
  </div>;
}

function Specimen({ sample, settings, font }: {
  sample: keyof typeof samples; settings?: ReturnType<typeof preset>; font: ReadingFontKey;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(body.current!);
    return () => observer.disconnect();
  }, []);
  const zh = sample !== "English";
  const lang = zh ? "zh-CN" : "en";
  const [headline, ...blocks] = samples[sample];
  const latinFirst = settings?.latin && zh ? "var(--display-latin), var(--display-cjk), var(--reading-fallback)" : undefined;
  return <section className="labColumn" data-adjusted={!!settings}>
    <div className="labLabel"><b>{settings ? "B" : "A"}</b>{settings ? "调整后" : "当前阅读器"}<small>{width} px</small></div>
    <article className="readerView" style={settings && {
      fontFamily: latinFirst ?? (zh ? "var(--body-cjk)" : "var(--body)"),
      fontSize: settings.size, maxWidth: settings.width + (zh ? "ic" : "ch")
    }}>
      <h1 lang={lang} style={settings && { lineHeight: settings.title, letterSpacing: zh ? 0 : undefined, fontFamily: latinFirst }}>{headline}</h1>
      <div ref={body} lang={lang} className="readerArticle readerBody" style={{
        fontFamily: latinFirst, fontSize: settings?.size ?? (!zh && font === "brush" ? "clamp(18px, 4.65vw, 21px)" : "clamp(17px, 4.4vw, 20px)"), fontWeight: settings?.weight,
        lineHeight: settings?.leading, letterSpacing: settings && settings.tracking + "em",
        WebkitTextStrokeWidth: (settings?.stroke ?? (zh && font === "serif" ? .012 : 0)) + "em"
      }}>
        {blocks.map((text, i) => {
          if (i === 1 || i === 4) {
            const Tag = i === 1 ? "h2" : "h3";
            return <Tag key={text} style={settings && { fontFamily: latinFirst, lineHeight: zh ? 1.35 : 1.2, fontSize: i === 1 ? "1.4em" : "1.2em" }}>{text}</Tag>;
          }
          return <p key={text} style={settings && { marginBottom: settings.gap + "em" }}>{text}</p>;
        })}
      </div>
    </article>
  </section>;
}

export function Playground() {
  const [sample, setSample] = useState<keyof typeof samples>("混排");
  const [font, setFont] = useState<ReadingFontKey>("serif");
  const [mode, setMode] = useState("对比");
  const [collapsed, setCollapsed] = useState(false);
  const [dark, setDark] = useState(false);
  const zh = sample !== "English";
  const [configs, setConfigs] = useState<Record<string, ReturnType<typeof preset>>>({});
  const key = font + (zh ? "zh" : "en");
  const settings = configs[key] ?? preset(zh, font);
  function update(patch: Partial<typeof settings>) {
    setConfigs({ ...configs, [key]: { ...settings, ...patch } });
  }
  useEffect(() => { ensureAllReadingFontStylesheets(); }, []);

  return <main lang="zh-CN" className={`typeLab font-${font} ${dark ? "color-dark" : "labPaper"}`}>
    <header>
      <strong><i>Aa</i> Typography Playground</strong>
      <Choices label="样文" items={["混排", "中文", "English"]} value={sample} change={setSample} />
      <Choices label="预览方式" items={["对比", "A 原版", "B 调整"]} value={mode} change={setMode} />
      <button className="labTheme" onClick={() => setDark(!dark)}>{dark ? "☀ 浅色" : "◐ 深色"}</button>
    </header>
    <div className="labDesk">
      <aside data-collapsed={collapsed}>
        <div className="labLabel"><b>B</b>排版参数<button className="labFold" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "展开" : "收起"}</button><button onClick={() => update(preset(zh, font))}>重置</button></div>
        <div className="labFonts">
          {(Object.keys(faces) as ReadingFontKey[]).map(f => <button key={f} className={"font-" + f} aria-pressed={f === font} onClick={() => setFont(f)}>
            <span aria-hidden="true">阅</span>{faces[f]}
          </button>)}
        </div>
        {ranges.map(([prop, name, min, max, step, unit]) => <label key={prop}>
          <span>{name}<output>{settings[prop]}{prop === "width" ? (zh ? "ic" : "ch") : unit}</output></span>
          <input type="range" aria-label={name} min={min} max={max} step={step} value={settings[prop]}
            onChange={event => update({ [prop]: event.target.valueAsNumber })} />
        </label>)}
        <label className="labCheck"><input type="checkbox" checked={settings.weight === 600} onChange={e => update({ weight: e.target.checked ? 600 : 400 })} />正文加粗 · 600</label>
        {zh && <label className="labCheck"><input type="checkbox" checked={settings.latin} onChange={e => update({ latin: e.target.checked })} />西文字体优先</label>}
        <p>字体与样文两栏同步，参数仅调整 B。切换到单栏可查看完整行宽。</p>
      </aside>
      {mode !== "B 调整" && <Specimen sample={sample} font={font} />}
      {mode !== "A 原版" && <Specimen sample={sample} font={font} settings={settings} />}
    </div>
  </main>;
}
