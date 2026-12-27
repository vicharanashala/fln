# Spec Delta

## Purpose

Defines what a diagnostic paper and its answer key look like when previewed and downloaded, so that what the superadmin checks is exactly what is printed.

## ADDED Requirements

### Requirement: The preview shows the printed pages
The system SHALL preview the question paper and the answer key as the same pages that would be downloaded, including before the paper is saved.

#### Scenario: Preview matches download
- **WHEN** the superadmin previews a saved paper and then downloads it
- **THEN** both have the same questions, in the same order, on the same pages

### Requirement: The question paper is a common paper
The question paper SHALL print on A4 with the paper's name, blank lines for Name, Class, Section and Date, numbered questions, and a page number on every page. It SHALL NOT show answers or level numbers.

#### Scenario: Printed header
- **WHEN** a paper is downloaded
- **THEN** its first page has the blank student lines and no student's name

#### Scenario: No hints
- **WHEN** a paper is downloaded
- **THEN** no answer, level number or concept code appears on it

### Requirement: Questions print complete
Every question SHALL print with its text, pictures, choices and answer space. A question SHALL NOT be split across pages or run past the page edge. Text SHALL be at least 18 pt, with at most 4 questions on a page.

#### Scenario: Question does not fit
- **WHEN** the next question is taller than the space left on the page
- **THEN** it starts on the next page

#### Scenario: Picture question from the question bank
- **WHEN** a paper has a question-bank counting question with the answer 7
- **THEN** 7 pictures are printed with it

#### Scenario: Hindi text
- **WHEN** a question or the paper's name contains Hindi text
- **THEN** it prints in Devanagari letters

### Requirement: The answer key is a separate document
The answer key SHALL be a separate PDF that lists, for every question, its number, level, question text and answer. Question numbers SHALL match the question paper.

#### Scenario: Multiple choice answer
- **WHEN** question 4 is multiple choice and the right choice is C, "12"
- **THEN** the key shows both the letter C and the value 12 for question 4

### Requirement: Papers and keys are not publicly reachable
The system SHALL give out question papers and answer keys only to a signed-in superadmin, never through a public link.

#### Scenario: Not signed in
- **WHEN** someone without a session requests a paper's answer key
- **THEN** the request is refused
