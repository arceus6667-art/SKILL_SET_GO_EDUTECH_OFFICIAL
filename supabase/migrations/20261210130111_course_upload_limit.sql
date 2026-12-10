-- Keep server-action PDF uploads within the hosting request-size limit.
update storage.buckets set file_size_limit=3145728 where id='course-evidence';
