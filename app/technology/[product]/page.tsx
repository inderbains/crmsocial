import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {technologyProducts} from '@/components/rv-marketing/technology-content';
import {TechnologyDetail} from '@/components/rv-marketing/TechnologyShowcase';

type PageProps = {params: Promise<{product:string}>};
export function generateStaticParams() {
  return technologyProducts.map(({slug})=>({product:slug}));
}
export async function generateMetadata({params}:PageProps):Promise<Metadata> {
  const {product:slug}=await params;
  const product=technologyProducts.find(item=>item.slug===slug);
  return product?{title:product.name+' | RealVolt',description:product.description}:{title:'RealVolt Platform'};
}
export default async function TechnologyPage({params}:PageProps) {
  const {product:slug}=await params;
  const product=technologyProducts.find(item=>item.slug===slug);
  if(!product)notFound();
  return <TechnologyDetail product={product}/>;
}
