import { useEffect, useState } from 'react';
import { Button, Modal, SearchField, Tooltip } from '@heroui/react';
import { ArrowUpRight, Magnifier, Moon, Sun } from '@gravity-ui/icons';
import AccessLabel from '../post/AccessLabel';
import { formatDate } from '../../lib/format';

type Entry = {
  title: string;
  date: string;
  url: string;
  text: string;
  tags: string[];
  access?: '试读' | '摘要';
};
const isDark = () => document.documentElement.dataset.theme === 'dark';

export default function Controls() {
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<Entry[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      if (
        !shortcut &&
        (event.key !== '/' ||
          event.altKey ||
          (event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]'))
      )
        return;
      event.preventDefault();
      setOpen(true);
    }
    setDark(isDark());
    const observer = new MutationObserver(() => setDark(isDark()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('keydown', keyboard);
    return () => {
      document.removeEventListener('keydown', keyboard);
      observer.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!open || entries || failed) return;
    const abort = new AbortController();
    fetch('/search.json', { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setEntries)
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
  }, [open, entries, failed]);
  function switchMode() {
    const root = document.documentElement;
    const next = !isDark();
    const mode = next ? 'dark' : 'light';
    try {
      localStorage.setItem('fox-theme', mode);
    } catch {}
    root.dataset.theme = mode;
    root.classList.toggle('dark', next);
    root.classList.toggle('light', !next);
    const bg = getComputedStyle(document.body).backgroundColor;
    document
      .querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')
      .forEach((el) => (el.content = bg));
  }
  const action = dark ? '切换到浅色模式' : '切换到深色模式';
  const term = query.trim().toLowerCase();
  const hits = term
    ? entries
        ?.map((entry) => {
          const score = entry.title.toLowerCase().includes(term)
            ? 3
            : entry.tags.join(' ').toLowerCase().includes(term)
              ? 2
              : entry.text.toLowerCase().includes(term)
                ? 1
                : 0;
          return { entry, score };
        })
        .filter((item) => item.score)
        .sort((a, b) => b.score - a.score)
        .map((item) => item.entry)
    : entries?.slice(0, 5);
  return (
    <div className="header-controls">
      <Tooltip delay={350}>
        <Button
          isIconOnly
          variant="ghost"
          aria-label="搜索文章"
          aria-keyshortcuts="Control+k Meta+k /"
          onPress={() => setOpen(true)}
        >
          <Magnifier width={18} height={18} aria-hidden />
        </Button>
        <Tooltip.Content placement="bottom">搜索文章　/</Tooltip.Content>
      </Tooltip>
      <Tooltip delay={350}>
        <Button isIconOnly variant="ghost" aria-label={action} onPress={switchMode}>
          <Sun className="day" width={18} height={18} aria-hidden />
          <Moon className="night" width={18} height={18} aria-hidden />
        </Button>
        <Tooltip.Content placement="bottom">{action}</Tooltip.Content>
      </Tooltip>
      <Modal.Backdrop
        isOpen={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) setQuery('');
        }}
      >
        <Modal.Container placement="top" scroll="inside">
          <Modal.Dialog className="w-full sm:max-w-xl">
            <Modal.CloseTrigger aria-label="关闭搜索" />
            <Modal.Header>
              <Modal.Heading>搜索文章</Modal.Heading>
              <SearchField
                aria-label="搜索标题、标签或正文"
                className="mt-3 w-full"
                value={query}
                onChange={setQuery}
                onSubmit={() => {
                  if (hits?.length) location.assign(hits[0].url);
                }}
              >
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input
                    autoFocus
                    className="w-full placeholder:text-muted"
                    placeholder="搜索标题、标签或正文…"
                  />
                  <SearchField.ClearButton aria-label="清空搜索" />
                </SearchField.Group>
              </SearchField>
            </Modal.Header>
            <Modal.Body className="px-6 pb-6">
              <div role="status" className="my-3 text-sm text-muted">
                {failed
                  ? '暂时无法载入文章'
                  : !hits
                    ? '正在载入文章…'
                    : !term
                      ? '最近更新'
                      : hits.length
                        ? '找到 ' + hits.length + ' 篇文章'
                        : '没有找到相关文章，换个关键词试试。'}
              </div>
              {failed && (
                <Button variant="secondary" onPress={() => setFailed(false)}>
                  重试
                </Button>
              )}
              {hits?.map((post) => (
                <a key={post.url} href={post.url} className="search-result">
                  <span>
                    <small>
                      {formatDate(post.date)}　{post.tags[0]}{' '}
                      {post.access && <AccessLabel label={post.access} />}
                    </small>
                    {post.title}
                  </span>
                  <ArrowUpRight aria-hidden width={16} height={16} />
                </a>
              ))}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}
