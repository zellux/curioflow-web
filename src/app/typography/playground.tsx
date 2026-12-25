"use client";

import { useEffect, useRef, useState } from "react";
import { ensureAllReadingFontStylesheets, type ReadingFontKey } from "../reading-fonts";
import "./playground.css";

const samples = {
  混排: [
    "当我们在屏幕上阅读，眼睛在寻找什么？",
    "早上七点，我在开往海边的列车上打开了一篇长文。窗外的树影一排排掠过，车厢里很安静。读到第三段，我才发现自己已经忘记了手里的屏幕。",
    "## 视线回到行首的那一刻",
    "把字号从 16px 调到 20px，改变的不只有字的大小。每一行能容下的字少了，眼睛也更频繁地回到左边。",
    "我试着把这段话分别排进两栏。一栏用 Source Serif 4，另一栏用思源宋体。即使把 line-height 都设成 1.8，纸面上的深浅依然不同。",
    "### 一个小实验",
    "读一遍「在iPad上打开PDF，共128页」，再读一遍「在 iPad 上打开 PDF，共 128 页」。留意数字、字母和汉字交界处的空隙。",
    "列车驶出隧道，玻璃上映出我的脸。我把屏幕的亮度调低了一格，接着读了下去。",
    "## 下一站还有 47 分钟",
    "隔壁座位的女孩把平板横了过来。她在看一份两栏排版的论文，左手拇指停在页边，右手握着一支白色的笔。每读完一栏，她就把页面往上推一点，恰好让下一段的开头落在屏幕中间。",
    "我也把手机横过来。开头那句「早上七点」现在离句号足有半个车窗那么远。读到段末，我竟往回找了两次，才知道自己落下了哪一行。",
    "### 试着收窄一格",
    "我把阅读区从 41 个汉字收窄到 36 个，空出来的地方留给页边。标题换了行，原来卡在右边的问号跟着最后几个字一起挪到了第二行。再往下读，手指翻页的次数多了一点。",
    "文章里有一小段英文：“A page is a place to pause.” 我把其中的 pause 标了出来。回头看时，浅黄色的底纹贴着字母 p 的下沿，和下一行的引号之间留了一线空白。",
    "## 到站前的十分钟",
    "车上的 Wi-Fi 断了，右上角的进度仍停在 83%。离线保存的那一页里有一串相机参数：ISO 400、35mm、f/2.8、1/125s。我逐个读过去，才留意到斜线两边的数字有多密。",
    "窗外的屋顶渐渐矮了，远处出现一条白线。邻座收起笔，把夹在保护套里的车票抽了出来。我本想截个图，记下刚才那组设置，手指却顺势翻到了下一页。",
    "等广播第二遍念出站名，我读完了最后一句。锁屏前看了一眼时间，08:16，比预计早了两分钟。"
  ],
  中文: [
    "城南的旧书店，雨天照常开门",
    "入秋以后，城南常常下雨。沿着河岸走到第二座桥，向右拐进小巷，能看见一家旧书店。门口的木牌上写着「雨天照常开门」。",
    "## 靠窗的那一排书",
    "店主把新收来的书平铺在窗台上，拿一块浅灰色的布，慢慢擦去书脊上的灰尘。有几本书的封面已经褪色，翻开来，墨迹却依旧清晰。",
    "我抽出一本散文集。扉页上用钢笔写着一行很小的字：“等梧桐叶落尽，我们再去一次杭州。”下面没有署名。",
    "### 书页之间",
    "有些句子旁边画了线，有些段落被细细圈起。读得久了，仿佛有一个人坐在对面，偶尔伸手指一指他喜欢的地方。",
    "走出书店时，雨已经停了。屋檐下积着的水，还在一滴一滴地落进青石板的缝隙里。",
    "## 一张迟到的明信片",
    "那本书我买了下来。到家拆开牛皮纸，一张薄薄的明信片从书脊深处滑出来，落在桌脚旁。正面是西湖，天色灰白，湖心有一条小船。船夫撑着篙，身子微微向前倾，船头坐着两个看不清面孔的人。",
    "翻过来，收信人的地址只写了一半。写到“柳浪闻莺”四个字，笔突然停住了。钢笔尖在最后一捺上洇出一点墨，背面也摸得到微微的凹痕。",
    "我把它放在灯下，拿出那本书对照。两个“杭”字的木字旁都写得很高，右下角的弯钩却一个朝里，一个朝外。看了半天，越看越拿不准。",
    "### 再去城南",
    "隔了一个星期，我带着明信片回到店里。店主正站在一把矮凳上，给最高一层的书架换标签。他听我讲完，把铅笔往耳后一夹，说：“你先坐，我找样东西。”",
    "柜台下面有只饼干盒。盖子一揭开，里面全是从旧书里掉出来的小东西：印着梅花的车票，折成三角的糖纸，一枚淡得快要看不见叶脉的银杏叶，还有几张小学生练字用的方格纸。",
    "“要是有人回来找呢？”",
    "他把铁盒往我面前推了推。盒底压着一封信，信封上标了书名、页码和收书的日子。字写得很小，一笔一画却分得清楚。",
    "## 临走的时候",
    "我向他借了那支铅笔，在一张空白纸条上写下书名和自己的电话号码。店主把纸条和明信片夹在一起，放进铁盒最上面。",
    "门外又下起了雨。这一回我没有急着走，搬了把凳子坐到窗边，从头读起那本散文集。读到杭州那一篇，窗台上已经积了浅浅一汪水。"
  ],
  English: [
    "What the eye follows across a page",
    "On the morning train to the coast, I opened a long essay. Rows of trees slipped past the window. By the third paragraph I had forgotten about the screen in my hands.",
    "## The return journey",
    "At the end of each line, the eye makes a small leap back to the left. Give it too far to travel and it may land on the very line it just finished.",
    "I set the same passage in two different faces. At 20 pixels the first looked crisp and compact. The second seemed to let a little more daylight through.",
    "### A small experiment",
    "Look away from the words for a moment. Notice the shape of the paragraph, the gaps around the heading and the faint paths of white running down the page.",
    "When the train came out of the tunnel, I turned the brightness down a little and went on reading.",
    "## Forty-seven minutes to the coast",
    "Across the aisle a woman was reading a paper on a tablet. Each page had two narrow columns. She held a pencil in her right hand and moved the page with her left thumb, a few lines at a time. The tip of the pencil hovered over the same spot on the glass.",
    "I turned my phone sideways. The opening sentence now stretched almost the length of the screen. I read to the bottom of the paragraph and found I had missed the line where the author introduced his sister. For half a page I had been wondering who she was.",
    "### One notch narrower",
    "I brought the margins in until the last few words of the title fell onto a second line. A short quotation that used to sit by itself now shared a line with the name of the person who had said it.",
    "There was a photograph under the quotation. A boy stood on a jetty with a blue bucket at his feet. Beneath it, in very small type, someone had recorded the date, the name of the bay and the speed of the wind. I could make out every word except the name of the bay.",
    "I enlarged the type by a single step. The caption came into focus, but the photograph had slipped off the top of the screen. I scrolled back to look at the boy again.",
    "## The last ten minutes",
    "By then the houses outside had grown shorter. A thin strip of silver appeared between two roofs and stayed with us all the way to the station. The woman across the aisle put her pencil away.",
    "I had meant to write down the settings I liked best. Instead I turned the page. The author and his sister were walking home along the beach, taking turns carrying the bucket. I wanted to know what was in it.",
    "The train slowed to a stop just as I reached the last line. I tucked the phone into my pocket and stepped down onto the platform."
  ]
};

const faces = { serif: "宋体", sans: "黑体", brush: "楷体" };
const ranges = [
  ["size", "字号", 15, 28, 1, "px"],
  ["leading", "行高", 1.3, 2.2, .01, ""],
  ["tracking", "字距", -.03, .08, .001, "em"],
  ["gap", "段间距", .5, 2, .05, "em"],
  ["stroke", "描边", 0, .02, .001, "em"],
  ["title", "标题行高", 1.05, 1.55, .01, ""],
  ["width", "行宽上限", 16, 85, 1, ""]
] as const;

const presets = ["当前版本", "清爽", "书籍感"] as const;
type Preset = typeof presets[number];

function preset(name: Preset, zh: boolean, font: ReadingFontKey) {
  const base = { weight: 400, latin: false };
  const serif = zh && font === "serif";
  const size = !zh && font === "brush" ? 21 : 20;
  switch (name) {
    case "当前版本":
      return { ...base, size, leading: zh ? 1.85 : 1.72, tracking: zh ? .01 : -.003,
        gap: 1.3, stroke: serif ? .012 : 0, title: 1.14, width: zh ? 41 : 72 };
    case "清爽":
      return { ...base, size, leading: zh ? 1.8 : 1.65, tracking: 0,
        gap: 1.1, stroke: 0, title: zh ? 1.3 : 1.14, width: zh ? 38 : 68 };
    case "书籍感":
      return { ...base, size: size + 1, leading: zh ? 1.9 : 1.75, tracking: zh ? .02 : 0,
        gap: 1.25, stroke: serif ? .006 : 0, title: zh ? 1.35 : 1.2, width: zh ? 36 : 62 };
  }
}

type Settings = ReturnType<typeof preset>;
type Configuration = { name: Preset; values: Settings; edited: boolean };

function Choices<T extends string>({ label, items, value, change }: {
  label: string; items: readonly T[]; value: T | null; change: (item: T) => void;
}) {
  return <div className="labChoices" role="group" aria-label={label}>
    {items.map(item => <button key={item} aria-pressed={value === item} onClick={() => change(item)}>{item}</button>)}
  </div>;
}

function Specimen({ sample, settings, font, label }: {
  sample: keyof typeof samples; settings?: Settings; label?: string; font: ReadingFontKey;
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
  return <section className="labColumn" data-adjusted={!!label}>
    <div className="labLabel"><b>{label ? "B" : "A"}</b>{label ?? "当前阅读器"}<small>{width} px</small></div>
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
        {blocks.map(text => {
          if (text.startsWith("##")) {
            const Tag = text.startsWith("## ") ? "h2" : "h3";
            return <Tag key={text} style={settings && { fontFamily: latinFirst, lineHeight: zh ? 1.35 : 1.2, fontSize: Tag === "h2" ? "1.4em" : "1.2em" }}>{text.slice(text.indexOf(" ") + 1)}</Tag>;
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
  const [configs, setConfigs] = useState<Record<string, Configuration>>({});
  const key = font + (zh ? "zh" : "en");
  const { name, values: settings, edited } = configs[key] ?? {
    name: "书籍感", values: preset("书籍感", zh, font), edited: false
  };
  function selectPreset(next: Preset) {
    setConfigs({ ...configs, [key]: { name: next, values: preset(next, zh, font), edited: false } });
    if (mode === "A 原版") setMode("B 调整");
  }
  function update(patch: Partial<Settings>) {
    setConfigs({ ...configs, [key]: { name, values: { ...settings, ...patch }, edited: true } });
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
        <div className="labLabel"><b>B</b>排版参数<button className="labFold" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "展开" : "收起"}</button><button onClick={() => selectPreset(name)}>重置</button></div>
        <Choices label="排版预设" items={presets} value={edited ? null : name} change={selectPreset} />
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
        <p>当前版本沿用阅读器的响应式排版，参数显示桌面参考值。重置可撤销微调。</p>
      </aside>
      {mode !== "B 调整" && <Specimen sample={sample} font={font} />}
      {mode !== "A 原版" && <Specimen sample={sample} font={font} label={edited ? name + " · 已微调" : name} settings={!edited && name === "当前版本" ? undefined : settings} />}
    </div>
  </main>;
}
