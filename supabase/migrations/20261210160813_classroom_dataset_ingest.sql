begin;
insert into public.course_datasets(course_id,classroom_path,original_path,classroom_sha256,original_sha256,description)
select id,'classroom/39b631db-5f28-43d2-9a87-d2dc812ef9c7.xlsx','staff-original/b7b91c2b-f08e-4ab5-a118-235551ece2f9.xlsx','024bfc21f30eee02a5a661e7171b484395a9b57fd8ba2aaeb7ec19e860353cc5','ec7fb858f49ce05625e861af7449d006d84814550fc9a847a14da1e6ff86b43b',
'Classroom copy: 196 Employees, 8 Departments, 458 Performance and 1,679 Attendance records. EmployeeID and DepartmentID relationships retained. Names, emails, dates of birth, salary, demographic and unnecessary profile fields removed. Retained cells verified against the source. Staff approval is required before learner download.'
from public.courses where slug='power-bi-applied-analytics';
-- One-time import of two known files; no read, list, replacement or approval permission.
-- Absolute expiry keeps this policy inert if this migration is replayed later.
create policy course_dataset_initial_import on storage.objects for insert to anon with check(
 bucket_id='course-datasets' and now()<'2026-12-10 16:25:00+00'::timestamptz and name in (
 'classroom/39b631db-5f28-43d2-9a87-d2dc812ef9c7.xlsx','staff-original/b7b91c2b-f08e-4ab5-a118-235551ece2f9.xlsx'));
commit;
