export type MailboxScope='office'|'personal';
export type OfficeFolder='inbox'|'sent'|'compose'|'drafts'|'settings';

export function mailNavigation({admin=false,hideBrokerage=false,contact=false,personalNotification=false,choice=null}:{admin?:boolean;hideBrokerage?:boolean;contact?:boolean;personalNotification?:boolean;choice?:MailboxScope|null}){
 const canUseOffice=admin&&!hideBrokerage&&!contact;
 const scope:MailboxScope=canUseOffice?(choice??(personalNotification?'personal':'office')):'personal';
 const folders=scope==='office'?['Compose','Inbox','Sent','Drafts','Settings']:contact?['Compose','Sent','Scheduled']:['Compose','Inbox','Sent','Drafts','Scheduled','Trash','Settings'];
 return {canUseOffice,scope,folders};
}
export function officeFolderFor(folder:string):OfficeFolder|undefined{
 if(folder==='Compose')return 'compose';
 if(folder==='Inbox')return 'inbox';
 if(folder==='Sent')return 'sent';
 if(folder==='Drafts')return 'drafts';
}
