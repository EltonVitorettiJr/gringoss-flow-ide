import {useEffect,useState} from 'react';
import {request} from '../http';
type Notice={id:string;title:string;message:string;created:number;seen:number};
export default function Notifications({audience}:{audience:'admin'|'customer'}){
 const [items,setItems]=useState<Notice[]>([]),[open,setOpen]=useState(false),[error,setError]=useState('');
 const query=`?audience=${audience}`;
 useEffect(()=>{let active=true;const load=async()=>{try{const data=await request<Notice[]>('notifications'+query);if(active){setItems(data);setError('');}}catch{if(active)setError('Não foi possível consultar as notificações.');}};void load();const timer=setInterval(load,5000);return()=>{active=false;clearInterval(timer);};},[query]);
 const unread=items.filter(n=>!n.seen).length;
 const mark=async()=>{const ids=items.filter(n=>!n.seen).map(n=>n.id);try{await request('notifications-read'+query,'POST',{ids});setItems(old=>old.map(n=>ids.includes(n.id)?{...n,seen:1}:n));}catch{setError('Não foi possível marcar como lidas.');}};
 return <div className="notice-wrap"><button type="button" className="notice-trigger" aria-label={`Notificações (${unread} não lidas)`} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>{unread>0&&<b className="notice-count">{unread>99?'99+':unread}</b>}<span>Notificações</span></button>{open&&<section className="notice-panel" aria-label="Notificações"><div className="notice-heading"><strong>Notificações</strong><button type="button" onClick={()=>setOpen(false)} aria-label="Fechar notificações">×</button></div>{error&&<p role="alert">{error}</p>}{unread>0&&<button type="button" className="notice-read" onClick={()=>void mark()}>Marcar todas como lidas</button>}{!items.length&&!error&&<p>Nenhuma notificação por enquanto.</p>}{items.map(n=><article key={n.id} className={n.seen?'':'notice-unread'}><strong>{n.title}</strong><p>{n.message}</p><small>{new Date(n.created).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></article>)}</section>}</div>;
}
