"use strict";

const { groups, categories, sources, caseSources, examples, summary, publicTrialScopes, publicTrials, failureReview, releaseCoverage } = window.ATLAS;
const $ = (id) => document.getElementById(id);
const groupById = new Map(groups.map((group) => [group.id, group]));
const categoryById = new Map(categories.map((category) => [category.id, category]));
const sourceById = new Map(sources.map((source) => [source.id, source]));
const publicScopeById = new Map(publicTrialScopes.map((scope) => [scope.id, scope]));
const gallerySourceById = new Map([...sources, ...caseSources].map((source) => [source.id, source]));
const exampleById = new Map(examples.map((example) => [example.id, example]));
const trialCaseByKey = new Map(examples.filter((e) => e.trialId).map((e) => [e.source + "/" + e.trialId, e]));
const reviewedSources = sources.filter((source) => source.review);
const reviewCaseByKey = new Map(examples.map((e) => [e.source + "/" + e.rawId, e]));
const reviewStates = { confirmed: "已确认", pending: "待核实", reference: "仅有成功子步骤" };
const caseOutcomes = { fail: "最终失败", recovery: "后来恢复", demo: "对照示范" };
const format = new Intl.NumberFormat("zh-CN");
const number = (value) => format.format(value);
const percent = (value) => (100 * value).toFixed(1) + "%";
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]
));
const option = (value, label) => '<option value="' + escapeHtml(value) + '">' + escapeHtml(label) + "</option>";
const urlAttrs = ' target="_blank" rel="noopener"';
const swatch = (group) => "--tone:" + group.color + "; --tint:" + group.color + "14;";
const namedDatasets = [{ id: "failtime", name: "FailTime" }, ...sources.filter((source) => source.parent !== "FailTime")];
const outcomeStyles = {
  fail: ["失败", "#405bd6"],
  anomaly: ["有异常标记", "#a45bce"],
  recovery: ["恢复或接管后完成", "#1e829c"],
  success: ["成功", "#65a88e"],
  normal: ["无异常标记", "#82b7d5"],
  demo: ["对照示范", "#a393bb"],
  unknown: ["标注待补", "#a1aab9"],
};
const initialGallerySize = 6;
let currentScope = "all";
let activeType = "wrong_object";
let gallerySize = initialGallerySize;
let currentVideo = null;
let trigger = null;
let videoRequest = 0;
let videoObjectUrl = null;

function timeLabel(value) {
  const minutes = Math.floor(value / 60);
  const seconds = (value % 60).toFixed(2).padStart(5, "0");
  return String(minutes).padStart(2, "0") + ":" + seconds;
}

function tag(type) {
  const item = categoryById.get(type);
  return '<span class="tag" style="' + swatch(groupById.get(item.group)) + '">' + escapeHtml(item.name) + "</span>";
}

function renderHero() {
  const feature = examples[0];
  $("featured").innerHTML =
    '<button class="feature-image" type="button" data-play="' + feature.id + '" aria-label="播放案例：' + escapeHtml(feature.title) + '">' +
      '<img src="' + feature.poster + '" alt="两只实体机械臂在台面上移动彩色方块，台面上摆着不同颜色的小碗。" width="768" height="576" fetchpriority="high">' +
      '<span class="frame-top"><span>' + escapeHtml(feature.srcLabel) + '</span><span>' + escapeHtml(feature.robot) + '</span></span>' +
      '<span class="play" aria-hidden="true"></span><span class="frame-bottom"><span class="onset-chip">失败起点 ' + timeLabel(feature.onset) + '</span></span>' +
    '</button><div class="feature-caption"><strong>' + escapeHtml(feature.title) + '</strong><span>' + categoryById.get(feature.primary).name + '</span></div>';
  const fields = [
    [summary.total, "条数据集记录（去重）"], [summary.classified, "条数据集记录已分类"],
    [categories.length, "种错误类型"], [examples.length, "段可播放案例"],
  ];
  $("summary").innerHTML = fields.map(([count, label]) =>
    '<div class="metric"><strong>' + number(count) + '</strong><span>' + label + '</span></div>'
  ).join("");
}

function renderTaxonomy() {
  $("taxonomy-cards").innerHTML = groups.map((group) => {
    const types = categories.filter((item) => item.group === group.id);
    const list = types.map((item) =>
      '<button type="button" class="type-button" aria-pressed="false" data-category="' + item.id + '">' + escapeHtml(item.name) + '</button>'
    ).join("");
    return '<article class="tax-card" style="' + swatch(group) + '"><h3><i class="category-symbol" aria-hidden="true"></i>' +
      escapeHtml(group.name) + '</h3><p>' + escapeHtml(group.description) + '</p><div class="tax-list">' + list + '</div></article>';
  }).join("");
  updateTaxonomy(activeType);
}

function updateTaxonomy(id) {
  activeType = id;
  const item = categoryById.get(id);
  document.querySelectorAll("[data-category]").forEach((button) =>
    button.setAttribute("aria-pressed", String(button.dataset.category === id))
  );
  $("taxonomy-detail").innerHTML = "<strong>" + escapeHtml(item.name) + "</strong><span>" + escapeHtml(item.definition) +
    '</span><button class="quiet-button" type="button" data-show-cases="' + id + '">查看该类录像</button>';
}

function scopeLabel() {
  return currentScope === "all" ? "全部数据集" : sourceById.get(currentScope)?.name || "FailTime";
}

function setScope(id) {
  currentScope = id;
  const publicScope = publicScopeById.get(id);
  const selected = publicScope || (id === "all" ? summary : id === "failtime" ? summary.failtime : sourceById.get(id));
  $("scope-context").textContent = id === "all"
    ? namedDatasets.length + " 个数据集 · 跨库汇总已去重"
    : selected.scope;
  $("chart-denominator").textContent = number(selected.classified) + " 条已分类";
  $("chart-caption").textContent = selected.classified
    ? "每类条数 ÷ 已分类记录 · " + number(selected.multi) + " 条含多个标签"
    : selected.emptyChart || "当前来源暂无可纳入统一分类的记录";
  $("chart").innerHTML = selected.classified ? categories.map((category) => ({
    ...category,
    count: selected.count[category.id] || 0,
    covered: selected.available.includes(category.id),
  })).sort((a, b) => Number(b.covered) - Number(a.covered) || b.count - a.count).map((item) => {
    const ratio = item.count / selected.classified;
    const stats = item.covered ? '<b>' + percent(ratio) + '</b><small>' + number(item.count) + '</small>' : "—";
    const action = publicScope ? 'data-audit-type="' + item.id + '" title="查看该类逐段证据"' :
      'data-show-cases="' + item.id + '" data-chart="true" title="查看该类录像"';
    return '<div class="chart-row" style="' + swatch(groupById.get(item.group)) + '"><button class="chart-name" ' +
      action + ' type="button">' + escapeHtml(item.name) +
      '</button><span class="track" aria-hidden="true"><i style="width:' + (100 * ratio) +
      '%"></i></span><span class="chart-number">' + stats + '</span></div>';
  }).join("") : '<p class="chart-empty">' + escapeHtml(selected.emptyChartDetail || "可查看该来源的结果记录和实拍案例。") + '</p>';

  const outcomes = Object.entries(outcomeStyles).filter(([key]) => selected.outcomes[key]);
  const coverage = selected.classified / selected.total;
  $("composition").innerHTML =
    '<div class="comp-overview"><strong>' + number(selected.total) + '</strong><span>条收录记录</span></div>' +
    '<div class="comp-bar" aria-hidden="true">' + outcomes.map(([key, [, color]]) =>
      '<i style="width:' + (100 * selected.outcomes[key] / selected.total) + '%;background:' + color + '"></i>'
    ).join("") + '</div><dl class="outcome-list">' + outcomes.map(([key, [label, color]]) =>
      '<div><dt><i style="background:' + color + '"></i>' + label + '</dt><dd>' + number(selected.outcomes[key]) + '</dd></div>'
    ).join("") + '</dl><div class="coverage"><div>错误类型覆盖<strong>' + number(selected.classified) + ' / ' +
    number(selected.total) + ' · ' + percent(coverage) + '</strong></div><span class="track" aria-hidden="true"><i style="width:' +
    (100 * coverage) + '%"></i></span></div>' +
    (publicScope ? '<button class="quiet-button source-cases" type="button" data-public-audit="true">查看原片和逐段证据</button>' :
      id !== "all" ? '<button class="quiet-button source-cases" type="button" data-source-cases="true">查看' +
      escapeHtml(scopeLabel()) + '的录像</button>' : "") +
    (selected.review ? '<div class="coverage"><div>逐条复核<strong>' + number(selected.review.reviewed) + ' 条 · 待核实 ' +
      number(selected.review.pending) + ' 条</strong></div><button class="quiet-button" type="button" data-failure-review="true">查看复核依据</button></div>' : "") +
    (id === "all" || releaseCoverage[id] ? '<button class="quiet-button source-cases" type="button" data-coverage="true">查看原始规模和收录范围</button>' : "");
  $("scope-method").textContent = selected.method;
  $("review-source").value = selected.review && id !== "all" ? id : "";
  $("review-status").value = "";
  renderMatrix();
  renderPublicAudit();
  renderFailureReview();
  renderReleaseCoverage();
}

function renderReleaseCoverage() {
  const entries = Object.entries(releaseCoverage);
  const matched = entries.filter(([id]) => id === currentScope);
  const records = matched.length ? matched : entries;
  const rows = records.map(([id, entry]) => {
    const source = sourceById.get(id);
    const links = entry.links.map(([name, url]) => '<a href="' + escapeHtml(url) + '"' + urlAttrs + '>' +
      escapeHtml(name) + '</a>').join(' <span aria-hidden="true">·</span> ');
    return '<tr><th scope="row">' + escapeHtml(source.name) + '</th><td>' + escapeHtml(entry.original) +
      '<div class="coverage-links">' + links + '</div></td><td>' + escapeHtml(entry.local) + '</td><td>' +
      escapeHtml(entry.limit) + '</td><td class="num-cell">' + number(source.classified) + '</td></tr>';
  }).join("");
  $("source-coverage-table").innerHTML = '<table aria-label="原始规模和本地收录"><thead><tr><th scope="col">来源</th>' +
    '<th scope="col">论文与公开范围</th><th scope="col">本地与复核范围</th><th scope="col">条数为什么减少</th>' +
    '<th scope="col">已分类</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

function renderFailureReview() {
  const source = $("review-source").value;
  const state = $("review-status").value;
  const records = failureReview.filter((row) => (!source || row.source === source) && (!state || row.status === state));
  $("failure-review-heading").textContent = number(records.length) + " 条" + (state ? " · " + reviewStates[state] : "");
  const rows = records.map((row) => {
    const exhibit = reviewCaseByKey.get(row.source + "/" + row.id);
    const watch = exhibit ? '<button class="quiet-button audit-watch" type="button" data-play="' + exhibit.id + '">站内播放</button>' : "";
    return '<tr><th scope="row">' + escapeHtml(sourceById.get(row.source).name) + '</th><td class="review-id" title="' +
      escapeHtml(row.id) + '">' + escapeHtml(row.display || row.id) + watch + '</td><td>' +
      escapeHtml(outcomeStyles[row.outcome][0]) + '</td><td>' + (row.labels.length ? row.labels.map(tag).join(" ") :
        '<span class="review-state">' + reviewStates[row.status] + '</span>') + '</td><td>' +
      (row.at ? '<strong>' + escapeHtml(row.at) + '</strong> · ' : "") + escapeHtml(row.proof) + '</td></tr>';
  }).join("");
  $("failure-review-table").innerHTML = rows ? '<table aria-label="本地录像逐条复核"><thead><tr>' +
    '<th scope="col">来源</th><th scope="col">原试次</th><th scope="col">结局</th><th scope="col">类型或复核状态</th>' +
    '<th scope="col">原片时点与依据</th></tr></thead><tbody>' + rows + '</tbody></table>' :
    '<p class="public-audit-empty">当前筛选无记录。</p>';
}

function renderStats() {
  const splits = sources.filter((source) => source.parent === "FailTime");
  const others = namedDatasets.filter((source) => source.id !== "failtime");
  $("scope-filter").innerHTML = option("all", "全部数据集（去重）") + option("failtime", "FailTime · 全部划分") +
    '<optgroup label="FailTime 划分">' + splits.map((source) => option(source.id, source.name)).join("") + '</optgroup>' +
    '<optgroup label="其他真机数据集">' + others.map((source) => option(source.id, source.name)).join("") + '</optgroup>' +
    '<optgroup label="作者公开的真机评测示例">' +
      publicTrialScopes.map((scope) => option(scope.id, scope.name)).join("") + '</optgroup>';
  const select = $("scope-filter");
  const requestedScope = new URLSearchParams(window.location.search).get("scope");
  if ([...select.options].some((item) => item.value === requestedScope)) select.value = requestedScope;
  select.addEventListener("change", (event) => setScope(event.target.value));
  setScope(select.value);
}

function renderPublicAudit(type = "") {
  const scope = publicScopeById.get(currentScope);
  const matching = publicTrials.filter((trial) =>
    (!scope?.source || trial.source === scope.source) && (!type || trial.labels.includes(type))
  );
  const heading = $("public-audit-heading");
  heading.textContent = (scope?.source ? scope.name : "两个项目") + " · " + number(matching.length) + " 段" +
    (type ? " · " + categoryById.get(type).name : "");
  const rows = matching.map((trial) => {
    const time = trial.time === null ? "" : "#t=" + trial.time;
    const labels = trial.labels.length ? trial.labels.map(tag).join(" ") : "—";
    const exhibit = trialCaseByKey.get(trial.source + "/" + trial.id);
    const watch = exhibit ? '<button class="quiet-button audit-watch" type="button" data-play="' + exhibit.id +
      '" aria-label="站内播放 ' + escapeHtml(exhibit.title) + '">站内播放</button>' : "";
    return '<tr><th scope="row">' + escapeHtml(gallerySourceById.get(trial.source).name) +
      '</th><td><a href="' + escapeHtml(trial.url + time) + '"' + urlAttrs + '>' + escapeHtml(trial.title) +
      '</a>' + watch + '</td><td>' + escapeHtml(outcomeStyles[trial.outcome][0]) + '</td><td>' + labels + '</td><td>' +
      escapeHtml(trial.proof) + (trial.time === null ? "" : " · " + timeLabel(trial.time)) + '</td></tr>';
  }).join("");
  $("public-audit-table").innerHTML = matching.length ?
    '<table aria-label="公开真机录像和逐段证据"><thead><tr><th scope="col">来源</th><th scope="col">原片</th>' +
    '<th scope="col">结局</th><th scope="col">错误类型</th><th scope="col">复核依据</th></tr></thead><tbody>' +
    rows + '</tbody></table>' : '<p class="public-audit-empty">当前范围内没有该类型的已核实录像。</p>';
  $("public-audit-reset").hidden = !type;
}

function showPublicAudit(type = "") {
  renderPublicAudit(type);
  const audit = $("public-audit");
  audit.open = true;
  audit.scrollIntoView();
}

function renderMatrix() {
  const matrixSources = publicScopeById.has(currentScope) ? publicTrialScopes.filter((scope) => scope.source) : sources;
  const headers = matrixSources.map((source) => '<th scope="col" class="num-cell">' + escapeHtml(source.short || source.name) + '</th>').join("");
  const rows = categories.map((category) => {
    const cells = matrixSources.map((source) => {
      if (!source.available.includes(category.id)) {
        return '<td class="num-cell" title="当前收录范围没有可统计的该类标注">—</td>';
      }
      const n = source.count[category.id] || 0;
      const opacity = source.classified ? (n / source.classified) * 0.35 : 0;
      return '<td class="num-cell"><span class="heat" style="--heat:' + opacity + '">' + number(n) + '</span></td>';
    }).join("");
    return '<tr><th scope="row">' + escapeHtml(category.name) + '</th>' + cells + '</tr>';
  }).join("");
  const totals = matrixSources.map((source) =>
    '<td class="num-cell">' + number(source.classified) + ' / ' + number(source.total) + '</td>').join("");
  $("matrix").innerHTML = '<table aria-label="各划分的标签记录条数"><thead><tr><th scope="col">错误类型</th>' +
    headers + '</tr></thead><tbody><tr><th scope="row">已分类 / 收录</th>' + totals + '</tr>' + rows + '</tbody></table>';
}

function renderSources() {
  const rows = sources.map((source) =>
    '<tr><th scope="row"><a href="' + escapeHtml(source.url) + '"' + urlAttrs + '>' + escapeHtml(source.name) + '</a></th><td>' +
    escapeHtml(source.platform) + '</td><td>' + escapeHtml(source.scope) + '</td><td class="num-cell">' + number(source.total) +
    '</td><td class="num-cell">' + number(source.classified) + '</td><td>' + escapeHtml(source.method) + '</td></tr>'
  ).join("");
  $("source-table").innerHTML = '<table aria-label="数据来源和统计覆盖"><thead><tr><th scope="col">数据划分</th><th scope="col">机械臂</th>' +
    '<th scope="col">收录范围</th><th scope="col" class="num-cell">收录</th><th scope="col" class="num-cell">已分类</th>' +
    '<th scope="col">依据</th></tr></thead><tbody>' + rows + '</tbody></table>';
  $("case-source-links").innerHTML = caseSources.map((source) =>
    '<li><a href="' + escapeHtml(source.url) + '"' + urlAttrs + '>' + escapeHtml(source.name) + '</a></li>'
  ).join("");
}

function recordingSource(example) {
  if (example.source.startsWith("short-")) return "ViFailback";
  return gallerySourceById.get(example.source).parent;
}

const galleryOrder = examples.slice(1);
galleryOrder.push(examples[0]);

function renderTypeOptions(groupId, desired = "") {
  $("type-filter").innerHTML = option("", "全部类型") + (groupId ? "" : option("reference", "未细分或对照")) + categories.filter((category) => !groupId || category.group === groupId)
    .map((category) => option(category.id, category.name)).join("");
  $("type-filter").value = desired;
}

function setupGallery() {
  $("group-filter").innerHTML = option("", "全部大类") + groups.map((group) => option(group.id, group.name)).join("");
  $("source-filter").innerHTML = option("", "全部来源") + namedDatasets.map((source) => option(source.id, source.name)).join("") +
    '<optgroup label="论文补充录像">' + option("public-trials", "两个项目 · 已复核录像") +
      caseSources.map((source) => option(source.id, source.name)).join("") + '</optgroup>' +
    '<optgroup label="FailTime 划分">' + sources.filter((source) => source.parent === "FailTime")
      .map((source) => option(source.id, source.name)).join("") + '</optgroup>';
  const params = new URLSearchParams(window.location.search);
  const category = categoryById.get(params.get("type"));
  const sourceSelect = $("source-filter");
  const requestedSource = params.get("source");
  if ([...sourceSelect.options].some((item) => item.value === requestedSource)) sourceSelect.value = requestedSource;
  const requestedOutcome = params.get("outcome");
  if (Object.hasOwn(caseOutcomes, requestedOutcome)) $("outcome-filter").value = requestedOutcome;
  if (category && requestedSource === "public-trials") gallerySize = initialGallerySize * 2;
  const group = category?.group || "";
  if (category) updateTaxonomy(category.id);
  $("group-filter").value = group;
  renderTypeOptions(group, category?.id);
  renderGallery();
}

function exampleTags(example) {
  if (!example.primary) {
    return '<span class="tag case-context">' + escapeHtml(example.badge || "类型待核实") + '</span>';
  }
  const types = [example.primary, ...example.labels.filter((label) => label !== example.primary)].map(tag).join("");
  const outcome = (example.trialId || example.showOutcome) && caseOutcomes[example.outcome];
  return types + (outcome ? '<span class="tag case-outcome" data-outcome="' + example.outcome + '">' + outcome + '</span>' : "");
}

function incidentCard(incident) {
  return '<dl class="case-times"><div><dt>目标移位</dt><dd>约 ' + timeLabel(incident.moved) +
    '</dd></div><div><dt>重新对齐</dt><dd>' + (incident.realigned === null ?
      "原片未见" : "约 " + timeLabel(incident.realigned)) + '</dd></div></dl>';
}

function mediaCard(example) {
  return '<article class="case"><button class="case-image" type="button" data-play="' + example.id +
    '" aria-label="播放案例：' + escapeHtml(example.title) + '"><img src="' + example.poster +
    '" alt="" loading="lazy" width="672" height="378"><span class="play" aria-hidden="true"></span><span class="card-time">' +
    example.length.toFixed(1) + ' 秒</span></button><div class="case-text"><div class="case-tags">' + exampleTags(example) +
    '</div><h3>' + escapeHtml(example.title) + '</h3><p>' + escapeHtml(example.caption) +
    '</p>' + (example.incident ? incidentCard(example.incident) : "") +
    '<div class="case-source"><span>' + escapeHtml(example.srcLabel) + '</span><span>' +
    (example.onset === null || example.incident ? escapeHtml(example.robot) :
      (example.onsetLabel || "起点") + " " + timeLabel(example.onset)) +
    '</span></div></div></article>';
}

function renderGallery() {
  const groupId = $("group-filter").value;
  const type = $("type-filter").value;
  const source = $("source-filter").value;
  const outcome = $("outcome-filter").value;
  const search = $("search").value.toLocaleLowerCase("zh-CN").trim();
  const selected = galleryOrder.filter((item) => {
    const matchingGroup = !groupId || item.labels.some((label) => categoryById.get(label).group === groupId);
    const matchingSource = !source || item.source === source ||
      (source === "failtime" && sourceById.get(item.source)?.parent === "FailTime") ||
      (source === "public-trials" && item.trialId);
    const searchable = [item.title, item.caption, item.robot, item.srcLabel, item.rawId, item.proof, caseOutcomes[item.outcome],
      ...item.labels.map((label) => categoryById.get(label).name)].join(" ").toLocaleLowerCase("zh-CN");
    const matchingType = !type || (type === "reference" ? !item.labels.length : item.labels.includes(type));
    return matchingGroup && matchingType && matchingSource && (!outcome || item.outcome === outcome) &&
      (!search || searchable.includes(search));
  });
  const visible = selected.slice(0, gallerySize);
  $("case-count").textContent = selected.length ? "显示 " + number(visible.length) + " / " + number(selected.length) + " 段案例 · " +
    number(new Set(selected.map(recordingSource)).size) + " 个录像来源" : "0 段案例";
  $("clear-filters").hidden = !(groupId || type || source || outcome || search);
  $("show-more").hidden = visible.length >= selected.length;
  $("gallery").innerHTML = selected.length ? visible.map(mediaCard).join("") :
    '<p class="empty">这个组合下没有案例。可以换一个错误类型，或清除部分筛选。</p>';
}

function showCases(id, scoped) {
  const category = categoryById.get(id);
  const group = category?.group || "";
  $("group-filter").value = group;
  renderTypeOptions(group, id || "");
  $("source-filter").value = scoped && currentScope !== "all" ? currentScope : "";
  $("outcome-filter").value = "";
  $("search").value = "";
  gallerySize = initialGallerySize;
  renderGallery();
  $("cases").scrollIntoView();
}

function renderIncident(incident) {
  const area = $("player-incident");
  area.hidden = !incident;
  if (!incident) {
    area.replaceChildren();
    return;
  }
  const marker = (label, time) =>
    '<button class="incident-marker" type="button" data-media-seek="' + time +
    '" aria-label="跳到' + label + ' 约 ' + timeLabel(time) + '" disabled><span>' + label +
    '</span><strong>约 ' + timeLabel(time) + '</strong></button>';
  const aligned = incident.realigned === null ?
    '<div class="incident-marker incident-missing"><span>重新对齐</span><strong>本次移位后原片未见</strong></div>' :
    marker("重新对齐", incident.realigned);
  area.innerHTML = '<p class="incident-target">' + escapeHtml(incident.target) +
    ' · 原片时间（录像复核）</p><div class="incident-steps">' + marker("目标移位", incident.moved) +
    aligned + '</div>' + (incident.note ? '<p class="incident-note">' + escapeHtml(incident.note) + '</p>' : "");
}

function openPlayer(id, button) {
  const example = exampleById.get(id);
  const dialog = $("player");
  const video = $("player-video");
  currentVideo = example;
  trigger = button;
  $("player-source").textContent = example.srcLabel + " · " + example.robot;
  $("player-title").textContent = example.title;
  $("player-caption").textContent = example.caption;
  $("player-tags").innerHTML = exampleTags(example);
  $("player-trace").textContent = "原始编号 " + example.rawId + " · " + example.camera + " · " + example.license;
  if (example.proof) $("player-trace").textContent += " · " + example.proof;
  const link = $("player-link");
  link.href = example.url;
  link.textContent = example.paper ? "查看原片" : example.source === "long" ? "打开原始 HDF5" : "查看原始数据";
  const paper = $("player-paper");
  paper.hidden = !example.paper;
  if (example.paper) paper.href = example.paper;
  const license = $("player-license");
  license.hidden = !example.licenseUrl;
  if (example.licenseUrl) license.href = example.licenseUrl;
  renderIncident(example.incident);
  $("seek-onset").hidden = example.onset === null || Boolean(example.incident);
  $("seek-onset").disabled = true;
  $("seek-onset").textContent = "跳到" + (example.onsetLabel || "失败起点");
  video.poster = example.poster;
  updatePosition();
  dialog.showModal();
  loadVideo(example, video);
  $("close-player").focus();
}

async function loadVideo(example, video) {
  const request = ++videoRequest;
  let src = example.video;
  let blob;
  if (window.location.protocol !== "file:") {
    try {
      const response = await fetch(src);
      if (response.ok) blob = await response.blob();
    } catch {
      // The media element can still try the original URL.
    }
  }
  if (request !== videoRequest) return;
  if (blob) {
    videoObjectUrl = URL.createObjectURL(blob);
    src = videoObjectUrl;
  }
  video.src = src;
  video.play().catch(() => {});
}

function updatePosition() {
  if (!currentVideo) return;
  const time = currentVideo.start + $("player-video").currentTime;
  const inlineTime = currentVideo.onset !== null && !currentVideo.incident;
  const eventTime = inlineTime ? " · " + (currentVideo.onsetLabel || "失败起点") + " " + timeLabel(currentVideo.onset) : "";
  const evidence = inlineTime && currentVideo.timeEvidence ? "（" + currentVideo.timeEvidence + "）" : "";
  $("player-position").textContent = (currentVideo.timeline || "原录像") + " " + timeLabel(time) + eventTime + evidence;
}

document.addEventListener("click", (event) => {
  const control = event.target.closest("button");
  if (!control) return;
  if (control.dataset.category) updateTaxonomy(control.dataset.category);
  if (control.dataset.showCases) showCases(control.dataset.showCases, Boolean(control.dataset.chart));
  if (control.dataset.sourceCases) showCases("", true);
  if (control.dataset.publicAudit) showPublicAudit();
  if (control.dataset.auditType) showPublicAudit(control.dataset.auditType);
  if (control.dataset.failureReview) {
    $("failure-review").open = true;
    $("failure-review").scrollIntoView();
  }
  if (control.dataset.coverage) {
    $("source-coverage").open = true;
    $("source-coverage").scrollIntoView();
  }
  if (control.id === "public-audit-reset") {
    renderPublicAudit();
    $("public-audit").querySelector("summary").focus({ preventScroll: true });
  }
  if (control.dataset.play) openPlayer(control.dataset.play, control);
  if (control.dataset.mediaSeek) seekPlayer(Number(control.dataset.mediaSeek), true);
});

$("group-filter").addEventListener("change", () => {
  renderTypeOptions($("group-filter").value);
  gallerySize = initialGallerySize;
  renderGallery();
});
for (const id of ["type-filter", "source-filter", "outcome-filter", "search"]) {
  $(id).addEventListener(id === "search" ? "input" : "change", () => {
    gallerySize = initialGallerySize;
    renderGallery();
  });
}
$("clear-filters").addEventListener("click", () => {
  $("group-filter").value = "";
  renderTypeOptions("");
  $("source-filter").value = "";
  $("outcome-filter").value = "";
  $("search").value = "";
  gallerySize = initialGallerySize;
  renderGallery();
  $("group-filter").focus();
});
$("show-more").addEventListener("click", () => {
  const oldSize = gallerySize;
  gallerySize += 6;
  renderGallery();
  $("gallery").querySelectorAll(".case-image")[oldSize]?.focus({ preventScroll: true });
});
$("close-player").addEventListener("click", () => $("player").close());
$("player").addEventListener("click", (event) => {
  if (event.target === $("player")) $("player").close();
});
$("player").addEventListener("close", () => {
  const video = $("player-video");
  video.pause();
  video.removeAttribute("src");
  video.load();
  videoRequest++;
  if (videoObjectUrl) {
    URL.revokeObjectURL(videoObjectUrl);
    videoObjectUrl = null;
  }
  currentVideo = null;
  if (trigger?.isConnected) trigger.focus({ preventScroll: true });
});
$("player-video").addEventListener("timeupdate", updatePosition);
$("player-video").addEventListener("loadedmetadata", () => {
  $("seek-onset").disabled = false;
  $("player-incident").querySelectorAll("[data-media-seek]").forEach((button) => button.disabled = false);
  updatePosition();
});
$("player-video").addEventListener("error", () => {
  if (currentVideo) $("player-position").textContent = "此浏览器未能播放片段，可以打开原始数据文件。";
});
function seekPlayer(time, pause = false) {
  const video = $("player-video");
  if (!currentVideo || !Number.isFinite(time) || !Number.isFinite(video.duration)) return;
  if (pause) video.pause();
  video.currentTime = Math.min(video.duration, Math.max(0, time - currentVideo.start));
  updatePosition();
}

$("seek-onset").addEventListener("click", () => seekPlayer(currentVideo?.onset));

renderHero();
renderTaxonomy();
$("review-source").innerHTML = option("", "全部已复核来源") + reviewedSources.map((source) => option(source.id, source.name)).join("");
$("review-status").innerHTML = option("", "全部状态") + Object.entries(reviewStates).map(([key, label]) => option(key, label)).join("");
$("review-source").addEventListener("change", renderFailureReview);
$("review-status").addEventListener("change", renderFailureReview);
renderStats();
renderSources();
setupGallery();
