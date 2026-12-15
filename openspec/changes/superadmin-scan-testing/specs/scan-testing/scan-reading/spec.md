# Spec Delta

## Purpose

Lets a superadmin upload a filled-in diagnostic paper and have it read by the same reader teachers use, without touching any student's data.

## ADDED Requirements

### Requirement: Only superadmins can run scan tests
The system SHALL allow only superadmins to run, list, open, change or delete scan tests.

#### Scenario: Teacher is refused
- **WHEN** a signed-in teacher tries to run a scan test
- **THEN** the request is refused

### Requirement: A filled-in paper can be uploaded
The system SHALL accept, for a chosen saved paper, either one PDF or one or more page photos (JPEG, PNG or WebP), up to 25 pages and 18 MB in total. Photos SHALL be read in the order shown, and the superadmin SHALL be able to change that order.

#### Scenario: Photos of each page
- **WHEN** the superadmin adds 14 photos for a 14-page paper and starts the test
- **THEN** all 14 are read as one sheet, in the order shown

#### Scenario: Wrong file
- **WHEN** the superadmin adds a Word document
- **THEN** it is refused with a message naming the accepted types

### Requirement: The shared reader is used
A scan test SHALL use the same instructions, marking input and Gemma 4 model family as teacher scanning. The superadmin SHALL be able to choose the service that runs it, from those with a key. The result SHALL record which was used.

#### Scenario: Service without a key
- **WHEN** no Google key is set
- **THEN** Google is shown but cannot be chosen

#### Scenario: Teacher scanning is unaffected
- **WHEN** a Google key is set
- **THEN** teacher scans are still sent to Ollama

#### Scenario: Model is shown
- **WHEN** a test finishes
- **THEN** its result names the model that read the sheet and how long it took

### Requirement: Readings are matched to questions by number
The system SHALL match each reading to the paper's question by the printed question number when it was read, and otherwise by position. It SHALL warn when the number of readings differs from the number of questions.

#### Scenario: A question was skipped by the reader
- **WHEN** the reader returns questions 1, 2 and 4 of a 4-question paper
- **THEN** question 3 is shown as not read, question 4 keeps its own reading, and a warning is shown

### Requirement: Reading problems are explained
When a sheet cannot be read, the system SHALL say why and what to do, and SHALL NOT save a result.

#### Scenario: PDF support is missing
- **WHEN** a PDF is uploaded on a server that cannot convert PDFs
- **THEN** the message says so and suggests uploading photos

#### Scenario: Poor photo
- **WHEN** a photo is too small to read
- **THEN** the message names that page and asks for a clearer one

### Requirement: Scan tests never affect students
A scan test SHALL NOT create or change any student's report, level, lock, worksheet or scan submission.

#### Scenario: After a test
- **WHEN** a scan test is completed
- **THEN** no student record has changed
