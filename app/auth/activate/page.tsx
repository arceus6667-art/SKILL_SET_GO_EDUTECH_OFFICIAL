import { ContentPage } from "@/components/content-page";
import { ActivationForm } from "./activation-form";
export const metadata={title:"Activate account",robots:{index:false,follow:false}};
export default function Activate(){
  return <ContentPage title="Activate your student account"><ActivationForm/></ContentPage>;
}
