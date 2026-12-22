// Test fixture only, bundled into a temporary directory.
import {EditorState} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {schema} from 'prosemirror-schema-basic';
window.usePM = () => {
  const el=document.querySelector('#prompt-textarea');
  const text=el.textContent;
  const state=EditorState.create({schema,doc:schema.node('doc',null,[
    schema.node('paragraph',null,[schema.text(text)]),
    schema.node('paragraph',null,[schema.text('続きの文章')])
  ])});
  const view=new EditorView({mount:el},{state,attributes:{id:'prompt-textarea'}});
  window.pmText=()=>view.state.doc.textBetween(0,view.state.doc.content.size,'\n');
};
