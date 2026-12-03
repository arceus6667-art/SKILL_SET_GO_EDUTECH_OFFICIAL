export const welcomeSubject = "Internship Enrollment Confirmed | Skill Set Go Edutech";
export const welcomeBody = `Dear {{student_name}},

Congratulations! Your enrollment for the {{internship_domain}} Internship Program at Skill Set Go Edutech has been successfully approved.

Your internship details are:

Student Name: {{student_name}}
User ID: {{student_id}}
Internship Domain: {{internship_domain}}
Batch: {{batch_id}}
Start Date: {{start_date}}

Account Access:
{{secure_account_setup_link}}

Please use the provided secure link to activate your account and access your internship workspace.

Your official Internship Offer Letter is attached to this email.

Upon successful completion and applicable approval, you will be eligible to receive your Certificate of Experience and Letter of Recommendation, included in your INR 500 internship enrollment plan.

We look forward to supporting your learning journey.

Regards,
Skill Set Go Edutech
Learn. Build. Prove.`;
export function fillTemplate(body:string,context:Record<string,unknown>) {
  return body.replace(/{{([a-z_]+)}}/g,(full: string,key:string)=>
    typeof context[key]==="string" || typeof context[key]==="number" ? String(context[key]) : full);
}
export const documentKinds = [
  ["offer_letter","Internship Offer Letter"],["experience_letter","Certificate of Experience"],["letter_of_recommendation","Letter of Recommendation"],
  ["student_id_card","Student ID Card"],["certificate_of_completion","Certificate of Completion"],
] as const;
export const sampleLayout = {orientation:"portrait",student_name:{x:70,y:540,size:20,width:450,align:"center"},
  student_id:{x:95,y:490,size:12},internship_domain:{x:95,y:463,size:12},batch_id:{x:95,y:435,size:12},
  start_date:{x:95,y:408,size:12},end_date:{x:95,y:380,size:12},issued_on:{x:95,y:340,size:12},
  document_number:{x:95,y:310,size:12},verification_qr:{x:405,y:70,size:100}};
