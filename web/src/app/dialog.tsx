import {useEffect,useRef, type ReactNode} from 'react'
export function Modal({children,drawer=false,onClose,label}:{children:ReactNode;drawer?:boolean;onClose:()=>void;label:string}) {
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
 return <dialog className={drawer?'sheet-shell':'modal-shell'} aria-label={label} ref={ref} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===ref.current)onClose()}}>{children}</dialog>
}
