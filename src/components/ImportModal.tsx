import React, { useRef, useState } from 'react';
import { Upload, Plus, X, Copy, Check, Trash2 } from 'lucide-react';
import { SentenceToken, VocabItem } from '../types/vocab';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  customWordCount: number;
  onImportWords: (words: VocabItem[], mode: 'merge' | 'replace') => void;
  onClearCustomWords: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const SAMPLE_JSON = `[
  {
    "id": "n1-custom-1",
    "chapter": "Chương 3",
    "chapterTitle": "Từ vựng bổ sung",
    "lesson": "Bài 4",
    "lessonNum": 4,
    "lessonTitle": "Danh sách tự nhập",
    "kanji": "網羅",
    "hira": "もうら",
    "hanViet": "VÕNG LA",
    "meaning": "Bao quát toàn bộ",
    "pos": "Động từ",
    "note": "Thường đi với 知識, 情報.",
    "exampleJp": "この本は必要な知識をすべて網羅している。",
    "exampleVi": "Cuốn sách này bao quát toàn bộ kiến thức cần thiết.",
    "tokens": [
      { "text": "この本", "isParticle": false },
      { "text": "は", "isParticle": true },
      { "text": "必要な知識", "isParticle": false },
      { "text": "を", "isParticle": true },
      { "text": "すべて網羅している。", "isParticle": false }
    ],
    "extraExamples": []
  }
]`;

function autoTokens(sentence: string): SentenceToken[] {
  if (!sentence) return [];
  const parts = sentence.match(/.{1,4}/g) || [sentence];
  return parts.map((text) => ({ text, isParticle: false }));
}

function normalizeImportedWord(raw: Record<string, unknown>, idx: number): VocabItem | null {
  const kanji = String(raw.kanji ?? '').trim();
  const hira = String(raw.hira ?? '').trim();
  const meaning = String(raw.meaning ?? '').trim();
  if ((!kanji && !hira) || !meaning) return null;

  const exampleJp = String(raw.exampleJp ?? '').trim() || `${kanji || hira}。`;
  const tokensRaw = Array.isArray(raw.tokens) ? raw.tokens : [];
  const tokens: SentenceToken[] = tokensRaw
    .map((t) => {
      if (typeof t === 'string') return { text: t, isParticle: false };
      if (t && typeof t === 'object' && 'text' in t) {
        return {
          text: String((t as SentenceToken).text ?? ''),
          isParticle: Boolean((t as SentenceToken).isParticle),
        };
      }
      return null;
    })
    .filter((t): t is SentenceToken => Boolean(t && t.text.trim()));

  const extraRaw = Array.isArray(raw.extraExamples) ? raw.extraExamples : [];
  const extraExamples = extraRaw
    .map((ex) => {
      if (!ex || typeof ex !== 'object') return null;
      const e = ex as Record<string, unknown>;
      const jp = String(e.jp ?? '').trim();
      const vi = String(e.vi ?? '').trim();
      if (!jp) return null;
      const exTokens = Array.isArray(e.tokens)
        ? (e.tokens as SentenceToken[]).map((t) => ({
            text: String(t?.text ?? ''),
            isParticle: Boolean(t?.isParticle),
          }))
        : autoTokens(jp);
      return { jp, vi, tokens: exTokens };
    })
    .filter((ex): ex is NonNullable<typeof ex> => Boolean(ex));

  const lessonNum = Number(raw.lessonNum);
  return {
    id: String(raw.id ?? `n1-custom-${Date.now()}-${idx}`).trim(),
    chapter: String(raw.chapter ?? 'Chương bổ sung').trim(),
    chapterTitle: String(raw.chapterTitle ?? 'Từ tự nhập').trim(),
    lesson: String(raw.lesson ?? 'Bài bổ sung').trim(),
    lessonNum: Number.isFinite(lessonNum) && lessonNum > 0 ? lessonNum : 99,
    lessonTitle: String(raw.lessonTitle ?? 'Danh sách cá nhân').trim(),
    kanji: kanji || hira,
    hira: hira || kanji,
    hanViet: String(raw.hanViet ?? '').trim(),
    meaning,
    pos: String(raw.pos ?? 'Danh từ').trim(),
    note: String(raw.note ?? '').trim(),
    exampleJp,
    exampleVi: String(raw.exampleVi ?? '').trim(),
    tokens: tokens.length > 0 ? tokens : autoTokens(exampleJp),
    extraExamples,
    isCustom: true,
  };
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  customWordCount,
  onImportWords,
  onClearCustomWords,
  onNotify,
}) => {
  const [modeTab, setModeTab] = useState<'json' | 'form'>('json');
  const [jsonText, setJsonText] = useState('');
  const [importStrategy, setImportStrategy] = useState<'merge' | 'replace'>('merge');
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    kanji: '',
    hira: '',
    hanViet: '',
    meaning: '',
    pos: 'Danh từ',
    chapter: 'Chương bổ sung',
    lesson: 'Bài 1',
    note: '',
    exampleJp: '',
    exampleVi: '',
  });

  if (!open) return null;

  const handleCopySample = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_JSON);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Không sao chép tự động được, vui lòng chọn văn bản thủ công.', 'error');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setJsonText(String(reader.result ?? ''));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleJsonSubmit = () => {
    const raw = jsonText.trim();
    if (!raw) {
      onNotify('Vui lòng dán nội dung JSON hoặc chọn tệp .json.', 'error');
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      const arr: unknown[] | null = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray(parsed.words)
          ? parsed.words
          : null;
      if (!arr) {
        onNotify('JSON phải là một mảng danh sách từ [...].', 'error');
        return;
      }
      const valid = arr
        .map((item: unknown, idx: number) =>
          item && typeof item === 'object'
            ? normalizeImportedWord(item as Record<string, unknown>, idx)
            : null
        )
        .filter((x: VocabItem | null): x is VocabItem => Boolean(x));
      if (valid.length === 0) {
        onNotify('Không tìm thấy từ hợp lệ (cần kanji/hira và meaning).', 'error');
        return;
      }
      onImportWords(valid, importStrategy);
      setJsonText('');
      onClose();
    } catch {
      onNotify('Cú pháp JSON chưa hợp lệ, vui lòng kiểm tra lại dấu phẩy và ngoặc.', 'error');
    }
  };

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const word = normalizeImportedWord(form, 0);
    if (!word) {
      onNotify('Vui lòng nhập ít nhất từ tiếng Nhật và nghĩa tiếng Việt.', 'error');
      return;
    }
    onImportWords([word], 'merge');
    setForm({
      kanji: '',
      hira: '',
      hanViet: '',
      meaning: '',
      pos: 'Danh từ',
      chapter: form.chapter,
      lesson: form.lesson,
      note: '',
      exampleJp: '',
      exampleVi: '',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Nhập thêm từ vựng N1</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lưu trực tiếp trên trình duyệt · Hiện có {customWordCount} từ tự nhập
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center gap-1 bg-slate-50 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setModeTab('json')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              modeTab === 'json'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Nhập hàng loạt (JSON)
          </button>
          <button
            type="button"
            onClick={() => setModeTab('form')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              modeTab === 'form'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Thêm từng từ
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {modeTab === 'json' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Chọn tệp .json
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={handleCopySample}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Đã chép mẫu' : 'Chép JSON mẫu'}
                  </button>
                </div>

                {customWordCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearCustomWords}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa từ tự nhập
                  </button>
                )}
              </div>

              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                rows={7}
                placeholder={SAMPLE_JSON}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
              />

              <div className="flex items-center gap-4 text-xs text-slate-600">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="strategy"
                    checked={importStrategy === 'merge'}
                    onChange={() => setImportStrategy('merge')}
                    className="accent-indigo-600"
                  />
                  Gộp thêm vào danh sách tự nhập
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="strategy"
                    checked={importStrategy === 'replace'}
                    onChange={() => setImportStrategy('replace')}
                    className="accent-indigo-600"
                  />
                  Thay thế toàn bộ từ tự nhập
                </label>
              </div>

              <button
                type="button"
                onClick={handleJsonSubmit}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
              >
                Nạp dữ liệu vào ứng dụng
              </button>
            </>
          ) : (
            <form onSubmit={handleSingleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Kanji *</span>
                  <input
                    value={form.kanji}
                    onChange={(e) => setForm({ ...form, kanji: e.target.value })}
                    placeholder="Ví dụ: 懸念"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-jp focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Hiragana *</span>
                  <input
                    value={form.hira}
                    onChange={(e) => setForm({ ...form, hira: e.target.value })}
                    placeholder="けねん"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-jp focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Âm Hán Việt</span>
                  <input
                    value={form.hanViet}
                    onChange={(e) => setForm({ ...form, hanViet: e.target.value })}
                    placeholder="HUYỀN NIỆM"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Từ loại</span>
                  <select
                    value={form.pos}
                    onChange={(e) => setForm({ ...form, pos: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option>Danh từ</option>
                    <option>Động từ</option>
                    <option>Tính từ な</option>
                    <option>Tính từ い</option>
                    <option>Phó từ</option>
                    <option>Liên từ</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Nghĩa tiếng Việt *</span>
                <input
                  value={form.meaning}
                  onChange={(e) => setForm({ ...form, meaning: e.target.value })}
                  placeholder="Mối lo ngại, băn khoăn"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Chương</span>
                  <input
                    value={form.chapter}
                    onChange={(e) => setForm({ ...form, chapter: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Bài học</span>
                  <input
                    value={form.lesson}
                    onChange={(e) => setForm({ ...form, lesson: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Ví dụ tiếng Nhật</span>
                <input
                  value={form.exampleJp}
                  onChange={(e) => setForm({ ...form, exampleJp: e.target.value })}
                  placeholder="景気後退への懸念が広がっている。"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-jp focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Dịch nghĩa ví dụ</span>
                <input
                  value={form.exampleVi}
                  onChange={(e) => setForm({ ...form, exampleVi: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Ghi chú</span>
                <input
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </label>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
              >
                <Plus className="w-4 h-4" />
                Lưu từ mới
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
