// Do not click, submit or replay. Prepare the user's existing send gesture.
function installFeedback(makeLine, report) {
  const editorSelector = '#prompt-textarea,[data-testid="composer-text-input"],'+
    'form textarea[name="prompt-textarea"],form .ProseMirror[contenteditable="true"],'+
    '[data-testid="composer"] [contenteditable="true"][role="textbox"]';
  const sendSelector = '#composer-submit-button,[data-testid="send-button"],'+
    '[data-testid="composer-send-button"],button[aria-label="プロンプトを送信"],'+
    'button[aria-label="送信"],button[aria-label="メッセージを送信"],'+
    'button[aria-label="Send"],button[aria-label="Send prompt"],button[aria-label="Send message"]';
  const writing = new WeakSet(), added = new WeakMap();
  let listeners, enterEditor = null, inserting = false, gesture = null;

  function findEditor() {
    const list = Array.from(document.querySelectorAll(editorSelector)).filter(el =>
      el.getClientRects().length && !el.closest('[inert],[aria-hidden="true"],[data-message-author-role],article') &&
      !el.disabled && !el.readOnly && (el.isContentEditable || el instanceof HTMLTextAreaElement));
    return list.find(el => el === document.activeElement) || list.find(el => el.isContentEditable) || list[0];
  }

  function notify(editor, line) {
    if (editor.classList.contains('ProseMirror')) {
      // Flush pending DOM changes through the editor's unbound key handler.
      editor.dispatchEvent(new KeyboardEvent('keydown',{key:'Unidentified',bubbles:false}));
    }
    editor.dispatchEvent(new InputEvent('input',{bubbles:true,
      inputType:line ? 'insertText' : 'deleteContentBackward',data:line || null}));
  }
  const setText = (el,s) => Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,s);
  function rollback() {
    const g = gesture;
    if (!g) return;
    gesture = null;
    clearTimeout(g.timer);
    const {editor, record} = g;
    if (!record || !editor.isConnected || added.get(editor)!==record || writing.has(editor)) return;
    const {node,line,parts} = record;
    // Only undo this insertion, never overwrite subsequent user edits.
    if (node) {
      // ProseMirror normalizes and replaces inserted paragraphs. Verify
      // both the exact generated line and its empty spacer after re-render.
      const tail = Array.from(editor.childNodes).slice(-parts.length);
      const end = tail[tail.length-1];
      if (tail.length !== parts.length || end.textContent !== line) return;
      if (!tail.every((n,i) => n===parts[i])) {
        if (!editor.classList.contains('ProseMirror') || tail.length!==2 ||
            !tail[0].matches?.('p') || !end.matches?.('p') ||
            end.childElementCount || tail[0].querySelector(':not(br)')) return;
      }
      if (tail.slice(0,-1).some(n=>n.textContent)) return;
      tail.forEach(n=>n.remove());
    } else {
      const suffix = '\n\n'+line;
      if (!editor.value.endsWith(suffix)) return;
      setText(editor,editor.value.slice(0,-suffix.length));
    }
    added.delete(editor);
    notify(editor,'');
    report('タップ取消・付加を解除');
  }
  function finish() {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    gesture = null;
  }
  function append(editor,phase) {
    if (writing.has(editor)) {report('IME 変換中・付加せず');return;}
    const plain = editor instanceof HTMLTextAreaElement;
    const text = plain ? editor.value : editor.textContent;
    if (!text.replace(/[\s\u200B\uFEFF]/gu,'')) {report('本文なし・付加せず');return;}
    const last = added.get(editor);
    let line = makeLine(), baseLine = '';
    const previous = last && text.endsWith(last.line) &&
      (plain ? text.endsWith('\n\n'+last.line) :
        last.node === editor.lastChild && last.node.textContent === last.line);
    if (previous && (last.baseLine || last.line === line)) return;
    const quotaTail = !previous && text.match(/(\[Resource Bridge: [^\r\n\]]*\])\s*$/u);
    const strategyAt = line.indexOf('\n\n[作戦: ');
    if (quotaTail && strategyAt >= 0) {
      // A quota-only draft may have survived a page reload. Keep its existing
      // quota value and append only the new strategy block through this path.
      baseLine = quotaTail[1];
      line = line.slice(strategyAt+2);
    } else if (!previous && /\[Resource Bridge: [^\r\n\]]*\](?:\s*\n\s*\[作戦: [^\r\n\]]+\][\s\S]*?\[\/作戦\])?\s*$/u.test(text)) {
      report('末尾に付加済み'); return;
    }
    inserting = true;
    try {
      let node,parts;
      if (plain) {
        const before = previous ? text.slice(0,-last.line.length-2) : text;
        if (!before.trim()) return;
        const result = before+'\n\n'+line;
        if (editor.maxLength>=0 && result.length>editor.maxLength) {report('入力文字数の上限');return;}
        setText(editor,result);
      } else if (previous) {
        ({node,parts}=last);
        node.textContent=line;
      } else {
        if (editor.classList.contains('ProseMirror') || editor.lastElementChild?.matches('p,div')) {
          const spacer = document.createElement('p');
          spacer.append(document.createElement('br'));
          node = document.createElement('p');
          node.textContent = line;
          parts = [spacer,node];
        } else {
          node = document.createTextNode(line);
          parts = [document.createElement('br'),document.createElement('br'),node];
        }
        editor.append(...parts);
      }
      const record = {line,node,parts,...(baseLine?{baseLine}:{})};
      added.set(editor,record);
      notify(editor,line);
      const visible = (plain ? editor.value : editor.textContent).endsWith(line);
      const kind = plain ? 'textarea' : editor.classList.contains('ProseMirror') ? 'ProseMirror' : '編集欄';
      report(phase+'・'+kind+(visible ? 'に付加' : 'に反映せず'));
      return previous ? null : record;
    } catch {report('入力欄の更新エラー');}
    finally {inserting=false;}
  }

  function handle(event) {
    if (event.defaultPrevented || inserting || !(event.target instanceof Element)) return;
    const down=event.type==='pointerdown', submit=event.type==='submit';
    if (down && (!event.isPrimary || event.button!==0)) return;
    const pressed = submit ? event.submitter : event.target.closest(sendSelector);
    if (!submit && !pressed) return;
    if (pressed && (!pressed.matches(sendSelector) ||
        pressed.matches(':disabled,[aria-disabled="true"],[data-testid*="stop"],[data-testid*="voice"]') ||
        /停止|音声|読み上げ|stop|voice|dictat/i.test(pressed.getAttribute('aria-label') || ''))) return;
    if (!event.isTrusted && !enterEditor) return;
    const editor=findEditor();
    if (!editor) {if (pressed) report('入力欄を検出できず');return;}
    if (!event.isTrusted && editor!==enterEditor) return;
    const container=editor.closest('form') || editor.closest('[data-testid="composer"],#thread-bottom-container');
    if (submit) {
      if (!container || event.target!==container || !event.target.matches('form')) return;
      if (!pressed && !container.querySelector(sendSelector)) return;
    } else if (!container?.contains(pressed) && !pressed.matches('#composer-submit-button,[data-testid="send-button"],[data-testid="composer-send-button"]')) {
      report('入力欄の外のボタン');return;
    }
    if (!down) {
      if (gesture?.editor===editor) finish();
      append(editor,submit ? 'フォーム送信' : 'クリック');
      return;
    }
    rollback();
    const record=append(editor,'押下');
    gesture={editor,record,id:event.pointerId, timer:setTimeout(rollback,15000)};
  }
  return enabled => {
    listeners?.abort();
    rollback();
    enterEditor = null;
    if (!enabled) return;
    listeners = new AbortController();
    const on = (name,cb) => window.addEventListener(name,cb,{capture:true,signal:listeners.signal});
    on('compositionstart',e => writing.add(e.target));
    on('compositionend',e => writing.delete(e.target));
    on('keydown',e => {
      if (!e.isTrusted || e.key!=='Enter' || e.keyCode===229 || e.isComposing || e.shiftKey || e.altKey) return;
      const editor=findEditor();
      if (editor?.contains(e.target)) {
        enterEditor=editor;
        report('Enter・送信操作待ち');
        setTimeout(() => { enterEditor = null; },0);
      }
    });
    on('pointerdown',handle);
    on('pointerup',e => {
      if (!gesture || e.pointerId!==gesture.id) return;
      clearTimeout(gesture.timer);
      gesture.timer=setTimeout(rollback,650);
    });
    on('pointercancel',e => { if (gesture?.id===e.pointerId) rollback(); });
    on('click',handle);
    on('submit',handle);
  };
}
