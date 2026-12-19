import type {Metadata} from 'next';
import RecoveryForm from './recovery-form';

export const metadata:Metadata={
 title:'Reset platform owner password | RealVolt',
 referrer:'no-referrer',
 robots:{index:false,follow:false},
};
export default function AdminRecoveryPage(){return <RecoveryForm/>;}
