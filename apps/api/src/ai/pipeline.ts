import { randomUUID } from 'node:crypto';
import type { DesignProposal, Feature, Plan, ProposedPage, Task } from '@desainview/shared';
import { callOpenAiCompatible, callOpenAiCompatibleJson } from './provider.js';
import { getConfig } from '../env.js';

/**
 * 100% Live OpenAI-Compatible 7-Stage Prompt Pipeline (Mock mode removed).
 */

export async function generateQuickQuestions(plan: Plan) {
  const { data, result } = await callOpenAiCompatibleJson<{
    intro: string;
    questions: Array<{ question: string; options: string[] }>;
    templateReason?: string;
  }>([
    {
      role: 'system',
      content: `Kamu adalah Senior Product Manager DesainView. Buat tepat 3 pertanyaan klarifikasi singkat bahasa Indonesia untuk memahami ide aplikasi user. Balas HANYA JSON:
{"intro":"kalimat pembuka singkat","questions":[{"question":"...","options":["opsi 1","opsi 2","opsi 3"]}],"templateReason":"alasan singkat rekomendasi starter template"}`,
    },
    { role: 'user', content: `Judul: ${plan.title}\nIde: ${plan.idea}` },
  ]);
  return { data, result };
}

export async function runStage1PrdGenerate(plan: Plan): Promise<{ contentMd: string; model: string }> {
  const res = await callOpenAiCompatible(
    [
      {
        role: 'system',
        content: `Kamu adalah Senior Product Manager. Tulis PRD lengkap dalam bahasa Indonesia menggunakan TEPAT 7 heading Inggris bernomor berikut:
## 1. Overview
## 2. Requirements
## 3. Core Features
(pecah menjadi ### 3.1 .. ### 3.5)
## 4. User Flow
(sertakan minimal 1 diagram mermaid \`\`\`mermaid flowchart TD ... \`\`\` — apit label dengan tanda kurung/slash memakai tanda kutip ganda, mis. A["Login (Email)"])
## 5. Architecture
(sertakan minimal 1 diagram mermaid \`\`\`mermaid flowchart LR ... \`\`\` — apit label dengan tanda kurung/slash memakai tanda kutip ganda)
## 6. Database Schema
(sertakan tabel/kolom inti ringkas dan diagram \`\`\`mermaid erDiagram ... \`\`\` — WAJIB tutup setiap kurung kurawal } dan blok kode \`\`\`)
## 7. Tech Stack
(ringkas dan padat agar seluruh 7 bagian beserta diagram Mermaid selesai utuh tanpa terpotong)`,
      },
      {
        role: 'user',
        content: `Judul: ${plan.title}\nIde: ${plan.idea}\nTech Stack: ${JSON.stringify(plan.techStack)}\nJawaban Klarifikasi: ${JSON.stringify(plan.questionAnswers.answers)}`,
      },
    ],
    { maxTokens: 8192 }
  );
  return { contentMd: res.text.trim(), model: res.model };
}

interface SkeletonItem {
  name: string;
  icon?: string;
  phase?: number;
  priority?: 'high' | 'medium' | 'low';
  summary: string;
  subFeatures?: Array<{ name: string; summary: string; spec?: string }>;
}

export async function runStage2And3Roadmap(plan: Plan, prdMd: string): Promise<Omit<Feature, 'planId'>[]> {
  const { data } = await callOpenAiCompatibleJson<{ features: SkeletonItem[] }>(
    [
      {
        role: 'system',
        content: `Ekstrak 3–6 fitur utama dari PRD beserta sub-fiturnya. Balas HANYA JSON:
{"features":[{"name":"...","icon":"layers","phase":1,"priority":"high","summary":"...","subFeatures":[{"name":"...","summary":"...","spec":"### Tujuan\\n...\\n\\n### Selesai bila\\n- ..."}]}]}`,
      },
      { role: 'user', content: `Proyek: ${plan.title}\n\n${prdMd.slice(0, 7500)}` },
    ],
    { maxTokens: 4096 }
  );

  const out: Omit<Feature, 'planId'>[] = [];
  let rootPos = 0;
  for (const item of data.features ?? []) {
    const rootId = randomUUID();
    rootPos += 1;
    out.push({
      id: rootId,
      parentId: null,
      icon: item.icon || 'layers',
      name: item.name,
      summary: item.summary,
      spec: `### Tujuan\n${item.summary}\n\n### Selesai bila\n- Seluruh sub-fitur selesai dan terverifikasi`,
      phase: Math.min(3, Math.max(1, Number(item.phase || 1))),
      source: 'ai',
      status: 'todo',
      isDraft: false,
      position: rootPos,
      priority: item.priority === 'high' || item.priority === 'low' ? item.priority : 'medium',
    });

    let subPos = 0;
    for (const sub of item.subFeatures ?? []) {
      subPos += 1;
      out.push({
        id: randomUUID(),
        parentId: rootId,
        icon: 'check-square',
        name: sub.name,
        summary: sub.summary,
        spec: sub.spec || `### Tujuan\n${sub.summary}`,
        phase: Math.min(3, Math.max(1, Number(item.phase || 1))),
        source: 'ai',
        status: 'todo',
        isDraft: false,
        position: subPos,
        priority: item.priority === 'high' || item.priority === 'low' ? item.priority : 'medium',
      });
    }
  }
  return out;
}

export async function runStage4Tasks(plan: Plan, features: Feature[]): Promise<Omit<Task, 'planId'>[]> {
  const targets = features.filter((f) => Boolean(f.parentId));
  const list = targets.length > 0 ? targets : features;
  const { data } = await callOpenAiCompatibleJson<{
    tasks: Array<{
      featureName?: string;
      layer?: Task['layer'];
      priority?: Task['priority'];
      title: string;
      description?: string;
      prompt: string;
    }>;
  }>(
    [
      {
        role: 'system',
        content: `Pecah daftar sub-fitur menjadi 2–3 task teknis per sub-fitur lengkap dengan prompt siap-paste untuk AI coding agent. Balas HANYA JSON:
{"tasks":[{"featureName":"...","layer":"backend|frontend|fullstack|infra","priority":"high|medium|low","title":"...","description":"...","prompt":"# Task: ..."}]}`,
      },
      {
        role: 'user',
        content: `Proyek: ${plan.title}\nStack: ${JSON.stringify(plan.techStack)}\nSub-fitur:\n${list
          .slice(0, 14)
          .map((f) => `- ${f.name} (Fase ${f.phase}, ${f.priority}): ${f.summary}`)
          .join('\n')}`,
      },
    ],
    { maxTokens: 4096 }
  );

  return (data.tasks ?? []).map((t, idx) => {
    const matched = list.find((f) => f.name.toLowerCase().includes(String(t.featureName || '').toLowerCase())) ?? list[0];
    const parent = features.find((p) => p.id === matched?.parentId) ?? matched;
    return {
      id: randomUUID(),
      featureId: parent?.id ?? null,
      title: t.title,
      description: t.description ?? t.title,
      prompt: t.prompt,
      layer: t.layer && ['frontend', 'backend', 'fullstack', 'infra'].includes(t.layer) ? t.layer : 'fullstack',
      priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
      status: 'todo' as const,
      pasted: false,
      position: idx + 1,
      log: [],
    };
  });
}

export interface ReconcileResult {
  featureOps: Array<{ op: 'add' | 'update' | 'remove'; targetId?: string; summary: string; featureName: string }>;
  taskOps: Array<{ op: 'add' | 'update' | 'remove'; targetId?: string; summary: string }>;
}

export async function runStage5And6Reconcile(
  prdContent: string,
  existingFeatures: Feature[],
  existingTasks: Task[]
): Promise<{
  result: ReconcileResult;
  addedFeatures: Omit<Feature, 'planId'>[];
  removedFeatureIds: string[];
  addedTasks: Omit<Task, 'planId'>[];
}> {
  const { data } = await callOpenAiCompatibleJson<{
    featureOps: Array<{
      op: 'add' | 'update' | 'remove';
      targetId?: string;
      name?: string;
      summary: string;
      spec?: string;
      phase?: number;
      priority?: 'high' | 'medium' | 'low';
    }>;
    taskOps: Array<{
      op: 'add' | 'update' | 'remove';
      targetId?: string;
      featureName?: string;
      title?: string;
      layer?: Task['layer'];
      priority?: Task['priority'];
      prompt?: string;
      summary: string;
    }>;
  }>([
    {
      role: 'system',
      content: `Bandingkan PRD terbaru terhadap daftar fitur dan task existing. Kembalikan hanya diff yang diperlukan dalam JSON:
{"featureOps":[{"op":"add|update|remove","targetId":"opsional","name":"...","summary":"...","spec":"...","phase":2,"priority":"medium"}],"taskOps":[{"op":"add|update|remove","targetId":"opsional","featureName":"...","title":"...","layer":"fullstack","priority":"medium","prompt":"# Task: ...","summary":"..."}]}`,
    },
    {
      role: 'user',
      content: `PRD:\n${prdContent.slice(0, 6000)}\n\nFitur existing:\n${JSON.stringify(existingFeatures.map((f) => ({ id: f.id, name: f.name, summary: f.summary })))}\n\nTask existing:\n${JSON.stringify(existingTasks.map((t) => ({ id: t.id, title: t.title, status: t.status })))}`,
    },
  ]);

  const featureOps: ReconcileResult['featureOps'] = [];
  const taskOps: ReconcileResult['taskOps'] = [];
  const addedFeatures: Omit<Feature, 'planId'>[] = [];
  const removedFeatureIds: string[] = [];
  const addedTasks: Omit<Task, 'planId'>[] = [];
  let nextFeatPos = existingFeatures.length + 1;
  let nextTaskPos = existingTasks.length + 1;

  for (const op of data.featureOps ?? []) {
    if (op.op === 'add' && op.name) {
      const fId = randomUUID();
      addedFeatures.push({
        id: fId,
        parentId: null,
        icon: 'sparkles',
        name: op.name,
        summary: op.summary,
        spec: op.spec || `### Tujuan\n${op.summary}`,
        phase: Math.min(3, Math.max(1, Number(op.phase || 2))),
        source: 'reconcile',
        status: 'todo',
        isDraft: false,
        position: nextFeatPos++,
        priority: op.priority ?? 'medium',
      });
      featureOps.push({ op: 'add', targetId: fId, featureName: op.name, summary: op.summary });
    } else if (op.op === 'remove' && op.targetId) {
      removedFeatureIds.push(op.targetId);
      featureOps.push({ op: 'remove', targetId: op.targetId, featureName: op.name ?? op.targetId, summary: op.summary });
    } else {
      featureOps.push({ op: op.op, targetId: op.targetId, featureName: op.name ?? '', summary: op.summary });
    }
  }

  for (const op of data.taskOps ?? []) {
    if (op.op === 'add' && op.title) {
      const tId = randomUUID();
      const matched = addedFeatures.find((f) => f.name === op.featureName) ?? existingFeatures.find((f) => f.name === op.featureName);
      addedTasks.push({
        id: tId,
        featureId: matched?.id ?? null,
        title: op.title,
        description: op.summary,
        prompt: op.prompt || `# Task: ${op.title}\n\n${op.summary}`,
        layer: op.layer ?? 'fullstack',
        priority: op.priority ?? 'medium',
        status: 'todo',
        pasted: false,
        position: nextTaskPos++,
        log: [{ at: new Date().toISOString(), message: 'Ditambahkan oleh reconcile-task', source: 'reconcile' }],
      });
      taskOps.push({ op: 'add', targetId: tId, summary: op.summary });
    } else {
      taskOps.push({ op: op.op, targetId: op.targetId, summary: op.summary });
    }
  }

  return { result: { featureOps, taskOps }, addedFeatures, removedFeatureIds, addedTasks };
}

export async function runStage7ChatSummary(messages: Array<{ role: string; text: string }>): Promise<string> {
  const res = await callOpenAiCompatible(
    [
      { role: 'system', content: 'Rangkum inti percakapan produk berikut dalam maksimal 3 kalimat bahasa Indonesia.' },
      { role: 'user', content: messages.map((m) => `${m.role}: ${m.text}`).join('\n').slice(0, 4000) },
    ],
    { maxTokens: 256, temperature: 0.2 }
  );
  return res.text.trim();
}

export async function generateLiveDesignProposal(plan: Plan, viewport: 'desktop' | 'mobile'): Promise<DesignProposal> {
  const width = viewport === 'mobile' ? 390 : 1440;
  const height = viewport === 'mobile' ? 844 : 960;
  const { data } = await callOpenAiCompatibleJson<{
    message: string;
    industry?: string;
    pages: Array<{
      id: string;
      name: string;
      route: string;
      purpose: string;
      composition: string;
      primaryInteraction: string;
      pageType?: string;
    }>;
  }>([
    {
      role: 'system',
      content: `Kamu adalah Senior UI/UX Designer. Usulkan 4 halaman utama untuk aplikasi user dalam JSON:
{"message":"ringkasan usulan singkat","industry":"saas","pages":[{"id":"dashboard","name":"Dashboard Utama","route":"/","purpose":"...","composition":"...","primaryInteraction":"...","pageType":"dashboard"}]}`,
    },
    { role: 'user', content: `Judul: ${plan.title}\nIde: ${plan.idea}\nViewport: ${viewport}` },
  ]);

  const pages: ProposedPage[] = (data.pages ?? []).slice(0, 6).map((p, i) => ({
    id: p.id.toLowerCase().replace(/[^a-z0-9-]/g, '') || `page-${i + 1}`,
    name: p.name,
    route: p.route.startsWith('/') ? p.route : `/${p.route}`,
    viewport: { width, height },
    purpose: p.purpose,
    composition: p.composition,
    primaryInteraction: p.primaryInteraction,
    selected: i === 0,
    pageType: p.pageType || 'dashboard',
    referenceIds: [],
  }));

  return {
    projectName: plan.title,
    message: data.message,
    templateIds: [],
    industry: data.industry || 'saas',
    pages,
  };
}

function isCompleteHtmlDocument(html: string): boolean {
  const lower = html.toLowerCase();
  return lower.includes('<body') && lower.includes('</body>') && lower.includes('</html>');
}

function stripHtmlFence(raw: string): string {
  return raw.replace(/^```(?:html)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

export async function generateLivePageHtml(opts: {
  plan: Plan;
  page: ProposedPage;
  tokensCss: string;
  instruction?: string;
  rememberedDecisions: string[];
}): Promise<string> {
  const cfg = getConfig();
  const baseUserPrompt = `Proyek: ${opts.plan.title}\nIde: ${opts.plan.idea}\nTujuan halaman: ${opts.page.purpose}\nKomposisi: ${opts.page.composition}\nInteraksi utama: ${opts.page.primaryInteraction}\nKeputusan desain sebelumnya: ${opts.rememberedDecisions.join('; ') || '-'}\nInstruksi revisi: ${opts.instruction || 'Generasi awal.'}`;

  const first = await callOpenAiCompatible(
    [
      {
        role: 'system',
        content: `Kamu adalah frontend designer ahli. Buat SATU dokumen HTML lengkap self-contained (<!doctype html> ... </html>) untuk halaman "${opts.page.name}" (${opts.page.route}).
Aturan ketat:
- Wajib menyisipkan blok <style> berisi token CSS berikut dan memakai CSS variable tersebut:
${opts.tokensCss}
- Tulis CSS RINGKAS (maksimal 90 baris di luar :root) agar output pasti memuat <body> lengkap, konten visual utama, dan script interaksi sampai tag penutup </body></html> tanpa terpotong.
- Gunakan desain terang bersih, modern, rapi, dan responsif dengan interaksi JS ringan (modal/drawer/filter) murni client-side.
- Jangan panggil fetch/API eksternal dan jangan pakai markdown fence.`,
      },
      { role: 'user', content: baseUserPrompt },
    ],
    { model: cfg.aiDesignModel, maxTokens: 8192, temperature: 0.35 }
  );

  let html = stripHtmlFence(first.text);
  if (first.finishReason !== 'length' && isCompleteHtmlDocument(html)) {
    return html;
  }

  // Retry once with ultra-compact CSS if output was truncated mid-style or missing </body></html>
  const retry = await callOpenAiCompatible(
    [
      {
        role: 'system',
        content: `Buat SATU dokumen HTML lengkap & RINGKAS (<!doctype html> ... </body></html>) untuk halaman "${opts.page.name}" (${opts.page.route}).
Aturan wajib:
- CSS kustom maksimal 55 baris (tulis satu baris per rule) supaya <body>, konten utama (KPI/tabel/kartu/tombol), dan <script> interaksi selesai 100% sampai </html>.
- Gunakan token CSS ini di :root:
${opts.tokensCss}
- Jangan pakai markdown fence dan jangan panggil fetch/API eksternal.`,
      },
      { role: 'user', content: baseUserPrompt },
    ],
    { model: cfg.aiDesignModel, maxTokens: 8192, temperature: 0.2 }
  );

  html = stripHtmlFence(retry.text);
  if (!isCompleteHtmlDocument(html)) {
    if (!html.toLowerCase().includes('<body')) {
      throw new Error('Output desain dari model AI terpotong sebelum <body>. Silakan coba generate ulang atau pilih model lain.');
    }
    if (!html.toLowerCase().includes('</body>')) html += '\n</body>';
    if (!html.toLowerCase().includes('</html>')) html += '\n</html>';
  }
  return html;
}
