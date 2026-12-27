## ADDED Requirements

### Requirement: Questions name what is printed
A template SHALL be able to print the name of the drawing chosen for a picture variable, in the singular and the plural.

#### Scenario: The drawing changes
- **WHEN** a question says "How many {{pic_many}} are there?" and the mango drawing is chosen
- **THEN** the paper prints "How many mangoes are there?" above mangoes

### Requirement: Ready-made questions are clear and can be marked
Every ready-made question SHALL start with a short bold question, avoid vague references, and have an answer the scan marking can check.

#### Scenario: Marking its own key
- **WHEN** a ready-made question's own answer is read back
- **THEN** it is marked correct, and no ready-made question needs to be checked by hand

### Requirement: One printed design
Papers and worksheets SHALL print Template Builder questions with the same type sizes, boxes and spacing, with no text below 18 pt and no writing box below 58 pt high.

#### Scenario: Blocks keep their places
- **WHEN** a ready-made question is printed with whatever values are drawn
- **THEN** nothing overlaps and no row has to be split

### Requirement: Pages are used well
A paper SHALL place as many questions on a page as fit, up to 6, and SHALL ask for the child's name, class, section and date on page 1 only.

#### Scenario: Later pages
- **WHEN** a paper has more than one page
- **THEN** pages after the first hold only questions, with the page number and the paper or child's name in small print at the foot

### Requirement: Matching leaves room to draw
A matching question SHALL print nothing between the two columns of dots, and SHALL NOT print every partner side by side.

#### Scenario: Shuffle
- **WHEN** the shuffle would leave all partners in order
- **THEN** the right column is moved by one place

### Requirement: Every level has ready-made templates
There SHALL be ready-made templates for all 109 levels, with enough different questions for a worksheet.

#### Scenario: A child who cannot read
- **WHEN** a question is for levels 1 to 18
- **THEN** it can be read out, and the child answers by ticking a picture or the teacher ticks what they saw

### Requirement: Teacher tasks
A level the curriculum checks by observation SHALL have a task that says what to do, what to look for, and gives three ticks: Yes, With help, Not yet.

#### Scenario: Printing
- **WHEN** a paper has teacher tasks
- **THEN** they start on a new page headed "For the teacher", after all the child's questions

### Requirement: Figures match their numbers
A figure SHALL be drawn from the question's values, and bad values SHALL be refused with a message that says what is needed.

#### Scenario: Shaded fraction
- **WHEN** a question uses 3 shaded parts of 8
- **THEN** the bar has 8 equal parts and 3 are shaded, on paper and in the preview
