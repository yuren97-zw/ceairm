export function workspaceHeading(title, action='', status='') {
  return '<header class="mw-heading"><h3>'+title+'</h3>'+action+'</header>'+status;
}

export function workspaceStatus(label, tone='') {
  return '<span class="mw-status'+(tone?' mw-status--'+tone:'')+'">'+label+'</span>';
}

export function workspaceFacts(values) {
  return '<dl class="mw-facts">'+values.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
}

export const workspaceBack = '<button type="button" class="btn secondary mw-back" data-mw-back>返回列表</button>';

export function createWorkspaceNavigation(root) {
  const view=root.ownerDocument?.defaultView;
  let open=false, opener=null, restore=null, focusDetail=false;
  const mobile=()=>view?.matchMedia('(max-width: 680px)').matches;
  return {
    get open(){return open;},
    show(button,focus=true){
      if(button)opener={dataset:{...button.dataset},y:view?.scrollY??0};
      open=true;
      focusDetail=focus;
    },
    back(){ open=false;restore=opener||{dataset:null,y:view?.scrollY??0};opener=null; },
    reset(){open=false;opener=null;restore=null;focusDetail=false;},
    render(html){
      const active=root.ownerDocument?.activeElement;
      const filters=root.querySelectorAll?.('[data-mw-filter]')??[];
      const activeFilter=[...filters].find(node=>node===active);
      const selection=activeFilter?.type==='search'?[activeFilter.selectionStart,activeFilter.selectionEnd]:null;
      const disclosures=new Set(Array.from(root.querySelectorAll?.('details[data-mw-disclosure][open]')??[], node=>node.dataset.mwDisclosure));
      root.innerHTML=html;
      for(const node of root.querySelectorAll?.('details[data-mw-disclosure]')??[]){
        if(disclosures.has(node.dataset.mwDisclosure))node.open=true;
      }
      if(activeFilter){
        const next=[...(root.querySelectorAll?.('[data-mw-filter]')??[])].find(node=>node.name===activeFilter.name);
        next?.focus({preventScroll:true});
        if(selection&&next?.setSelectionRange)next.setSelectionRange(...selection);
      }
      if(focusDetail){
        focusDetail=false;
        if(mobile()){
          const back=root.querySelector('[data-mw-back]');
          back?.focus({preventScroll:true});
          if(back)root.scrollIntoView({block:'start',behavior:'instant'});
        }
      }
      if(restore){
        const {dataset,y}=restore;
        restore=null;
        const keys=Object.keys(dataset||{});
        const entry=(keys.length?[...(root.querySelectorAll?.('button')??[])].find(button=>keys.every(key=>dataset[key]===button.dataset[key])):null)||root.querySelector('.mw-item');
        if(mobile())view.scrollTo({top:y,behavior:'instant'});
        entry?.focus({preventScroll:true});
      }
    }
  };
}
