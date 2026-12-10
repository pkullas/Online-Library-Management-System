    // Keep the entire library in one browser-local data object.
    const STORAGE_KEY = "online-library-management-v1";
    const DAILY_PENALTY = 5;
    const formatCurrency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
    const emptyData = () => ({ books: [], members: [], loans: [] });
    let data = emptyData();
    let noticeTimer;

    const themeToggle = document.getElementById("theme-toggle");
    const themeIcon = document.getElementById("theme-icon");
    const themeColorMeta = document.getElementById("theme-color-meta");

    function updateThemeControls(theme) {
      const isDark = theme === "dark";
      document.documentElement.dataset.theme = theme;
      themeIcon.textContent = isDark ? "☀" : "☾";
      themeToggle.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} theme`);
      themeToggle.title = `Switch to ${isDark ? "light" : "dark"} theme`;
      themeColorMeta.content = isDark ? "#0f172a" : "#eff6ff";
    }

    updateThemeControls(document.documentElement.dataset.theme || "light");
    themeToggle.addEventListener("click", () => {
      const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      updateThemeControls(nextTheme);
      localStorage.setItem("library-theme", nextTheme);
    });

    function loadData() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) return;
        const parsed = JSON.parse(saved);
        if (!parsed || !Array.isArray(parsed.books) || !Array.isArray(parsed.members) || !Array.isArray(parsed.loans)) {
          throw new Error("Saved library data has an unexpected format.");
        }
        data = parsed;
      } catch (error) {
        console.error("Could not load library data:", error);
        showNotice("Saved library data could not be loaded. Your session is starting with an empty library.", "error");
        data = emptyData();
      }
    }

    function saveData() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return true;
      } catch (error) {
        console.error("Could not save library data:", error);
        showNotice("Your change could not be saved in this browser. Check available storage and try again.", "error");
        return false;
      }
    }

    function showNotice(message, type) {
      const notice = document.getElementById("notice");
      window.clearTimeout(noticeTimer);
      notice.textContent = message;
      notice.className = `notice show ${type}`;
      noticeTimer = window.setTimeout(() => notice.classList.remove("show"), 5000);
    }

    function escapeHTML(value) {
      return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[character]);
    }

    function createId() {
      return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    }

    function localDateString(date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }

    function addDays(dateString, days) {
      const date = new Date(`${dateString}T12:00:00`);
      date.setDate(date.getDate() + days);
      return localDateString(date);
    }

    function daysBetween(earlier, later) {
      const start = Date.parse(`${earlier}T00:00:00Z`);
      const end = Date.parse(`${later}T00:00:00Z`);
      return Math.floor((end - start) / 86400000);
    }

    function activeLoans() {
      return data.loans.filter(loan => !loan.returnedAt);
    }

    function overdueLoans() {
      const today = localDateString(new Date());
      return activeLoans().filter(loan => loan.dueDate < today);
    }

    function findBook(id) { return data.books.find(book => book.id === id); }
    function findMember(id) { return data.members.find(member => member.id === id); }
    function normalizeCollegeId(collegeId) { return String(collegeId ?? "").trim().toLowerCase(); }
    function collegeIdAlreadyExists(collegeId, exceptId) {
      const normalizedId = normalizeCollegeId(collegeId);
      return Boolean(normalizedId && data.members.some(member =>
        member.id !== exceptId && normalizeCollegeId(member.collegeId) === normalizedId));
    }

    function renderTable(id, rows, renderRow, emptyText, columns) {
      document.getElementById(id).innerHTML = rows.length
        ? rows.map(renderRow).join("")
        : `<tr><td class="empty-row" colspan="${columns}">${emptyText}</td></tr>`;
    }

    function renderBooks() {
      const search = document.getElementById("book-search").value.trim().toLowerCase();
      const books = data.books.filter(book =>
        [book.title, book.author, book.category].some(value => value.toLowerCase().includes(search))
      );
      document.getElementById("book-count").textContent = `${data.books.length} ${data.books.length === 1 ? "book" : "books"} in your library`;
      renderTable("books-table", books, book => `<tr>
        <td><strong>${escapeHTML(book.title)}</strong></td><td>${escapeHTML(book.author)}</td>
        <td><span class="pill">${escapeHTML(book.category)}</span></td>
        <td>${book.available} / ${book.quantity}</td>
        <td><div class="table-actions">
          <button class="secondary-button" type="button" data-edit-book="${escapeHTML(book.id)}">Edit</button>
          <button class="danger-button" type="button" data-delete-book="${escapeHTML(book.id)}">Delete</button>
        </div></td>
      </tr>`, search ? "No books match your search." : "No books yet. Add your first book above.", 5);
    }

    function renderMembers() {
      document.getElementById("member-count").textContent = `${data.members.length} ${data.members.length === 1 ? "member" : "members"}`;
      renderTable("members-table", data.members, member => `<tr>
        <td><strong>${escapeHTML(member.name)}</strong></td><td>${escapeHTML(member.collegeId ?? "—")}</td>
        <td>${escapeHTML(member.phone)}</td>
        <td><div class="table-actions">
          <button class="secondary-button" type="button" data-edit-member="${escapeHTML(member.id)}">Edit</button>
          <button class="danger-button" type="button" data-delete-member="${escapeHTML(member.id)}">Delete</button>
        </div></td>
      </tr>`, "No members yet. Add your first member above.", 4);
    }

    function renderBorrowOptions() {
      const memberSelect = document.getElementById("borrow-member");
      const bookSelect = document.getElementById("borrow-book");
      const selectedMember = memberSelect.value;
      const selectedBook = bookSelect.value;
      memberSelect.innerHTML = `<option value="">Choose a member</option>` + data.members.map(member =>
        `<option value="${escapeHTML(member.id)}">${escapeHTML(member.name)}</option>`
      ).join("");
      bookSelect.innerHTML = `<option value="">Choose a book</option>` + data.books.filter(book => book.available > 0).map(book =>
        `<option value="${escapeHTML(book.id)}">${escapeHTML(book.title)} (${book.available} available)</option>`
      ).join("");
      if (data.members.some(member => member.id === selectedMember)) memberSelect.value = selectedMember;
      if (data.books.some(book => book.id === selectedBook && book.available > 0)) bookSelect.value = selectedBook;
      document.querySelector('#borrow-form button[type="submit"]').disabled = !data.members.length || !data.books.some(book => book.available > 0);
      document.getElementById("borrow-help").textContent = !data.members.length
        ? "Add a member before recording a borrowing."
        : !data.books.some(book => book.available > 0)
          ? "Add a book or increase the available copies before recording a borrowing."
          : "The due date is set to 14 days after the borrow date.";
    }

    function renderLoans() {
      const search = document.getElementById("loan-search").value.trim().toLowerCase();
      const loans = activeLoans().filter(loan => {
        const book = findBook(loan.bookId);
        const member = findMember(loan.memberId);
        return [book?.title, member?.name, member?.phone]
          .some(value => value?.toLowerCase().includes(search));
      });
      renderTable("loans-table", loans, loan => `<tr>
        <td><strong>${escapeHTML(findBook(loan.bookId)?.title ?? "Deleted book")}</strong></td>
        <td>${escapeHTML(findMember(loan.memberId)?.name ?? "Deleted member")}</td>
        <td>${escapeHTML(findMember(loan.memberId)?.phone ?? "—")}</td>
        <td>${escapeHTML(loan.borrowDate)}</td><td>${escapeHTML(loan.dueDate)}</td>
        <td><button class="primary-button" type="button" data-return-loan="${escapeHTML(loan.id)}">Return</button></td>
      </tr>`, search ? "No borrowed books match your search." : "There are no books currently borrowed.", 6);
    }

    function renderHistory() {
      const search = document.getElementById("history-search").value.trim().toLowerCase();
      const today = localDateString(new Date());
      const loans = data.loans
        .slice()
        .sort((a, b) => b.borrowDate.localeCompare(a.borrowDate))
        .filter(loan => {
          const book = findBook(loan.bookId);
          const member = findMember(loan.memberId);
          return [book?.title, member?.name, member?.phone]
            .some(value => value?.toLowerCase().includes(search));
        });
      renderTable("history-table", loans, loan => {
        const overdue = !loan.returnedAt && loan.dueDate < today;
        const status = loan.returnedAt ? "Returned" : overdue ? "Overdue" : "Borrowed";
        const statusClass = loan.returnedAt ? "status-returned" : overdue ? "status-overdue" : "";
        return `<tr>
          <td><strong>${escapeHTML(findBook(loan.bookId)?.title ?? "Deleted book")}</strong></td>
          <td>${escapeHTML(findMember(loan.memberId)?.name ?? "Deleted member")}</td>
          <td>${escapeHTML(findMember(loan.memberId)?.phone ?? "—")}</td>
          <td>${escapeHTML(loan.borrowDate)}</td>
          <td>${escapeHTML(loan.dueDate)}</td>
          <td>${escapeHTML(loan.returnedAt ?? "—")}</td>
          <td><span class="pill ${statusClass}">${status}</span></td>
        </tr>`;
      }, search ? "No history matches your search." : "No borrowing history yet.", 7);
    }

    function renderOverdue() {
      const loans = overdueLoans();
      const today = localDateString(new Date());
      const totalPenalty = loans.reduce((total, loan) =>
        total + daysBetween(loan.dueDate, today) * DAILY_PENALTY, 0);
      document.getElementById("overdue-count").textContent = loans.length
        ? `${loans.length} ${loans.length === 1 ? "book is" : "books are"} overdue · ${formatCurrency.format(totalPenalty)} total penalty`
        : "No overdue books";
      renderTable("overdue-table", loans, loan => `<tr class="overdue-row">
        <td><strong>${escapeHTML(findBook(loan.bookId)?.title ?? "Deleted book")}</strong></td>
        <td>${escapeHTML(findMember(loan.memberId)?.name ?? "Deleted member")}</td>
        <td>${escapeHTML(loan.dueDate)}</td>
        <td><span class="pill status-overdue">${daysBetween(loan.dueDate, today)} days overdue</span></td>
        <td><strong>${formatCurrency.format(daysBetween(loan.dueDate, today) * DAILY_PENALTY)}</strong></td>
      </tr>`, "You’re all caught up. No overdue books.", 5);
    }

    function renderDashboard() {
      document.getElementById("stat-books").textContent = data.books.reduce((total, book) => total + book.quantity, 0);
      document.getElementById("stat-members").textContent = data.members.length;
      document.getElementById("stat-borrowed").textContent = activeLoans().length;
      document.getElementById("stat-overdue").textContent = overdueLoans().length;
    }

    function renderAll() {
      renderBooks();
      renderMembers();
      renderBorrowOptions();
      renderLoans();
      renderHistory();
      renderOverdue();
      renderDashboard();
    }

    document.querySelectorAll(".nav-button").forEach(button => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".nav-button").forEach(tab => tab.setAttribute("aria-selected", String(tab === button)));
        document.querySelectorAll(".page").forEach(page => page.classList.toggle("hidden", page.id !== `page-${button.dataset.page}`));
      });
    });

    document.querySelectorAll("[data-go]").forEach(button => {
      button.addEventListener("click", () => document.querySelector(`[data-page="${button.dataset.go}"]`).click());
    });

    function addRecord(formId, collection, readRecord, successMessage) {
      document.getElementById(formId).addEventListener("submit", event => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!form.reportValidity()) return;
        const record = readRecord(form);
        if (!record) return;
        data[collection].push({ id: createId(), ...record });
        if (!saveData()) {
          data[collection].pop();
          return;
        }
        form.reset();
        renderAll();
        showNotice(successMessage, "success");
      });
    }

    addRecord("book-form", "books", form => {
      const title = form.elements.title.value.trim();
      const author = form.elements.author.value.trim();
      const category = form.elements.category.value.trim();
      if (!title || !author || !category) {
        showNotice("Title, author, and category cannot be empty.", "error");
        return null;
      }
      const quantity = Number(form.elements.quantity.value);
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        showNotice("Quantity must be a whole number greater than zero.", "error");
        return null;
      }
      return { title, author, category, quantity, available: quantity };
    }, "Book added to your library.");

    addRecord("member-form", "members", form => {
      const name = form.elements.name.value.trim();
      const collegeId = form.elements.collegeId.value.trim();
      const phone = form.elements.phone.value.trim();
      if (!name || !collegeId || !phone) {
        showNotice("Name, college ID, and phone cannot be empty.", "error");
        return null;
      }
      if (collegeIdAlreadyExists(collegeId)) {
        showNotice("A member with this college ID already exists.", "error");
        return null;
      }
      return { name, collegeId, phone };
    }, "Member added to your library.");

    document.getElementById("book-search").addEventListener("input", renderBooks);
    document.getElementById("loan-search").addEventListener("input", renderLoans);
    document.getElementById("history-search").addEventListener("input", renderHistory);

    function bindDelete(tableId, selector, dataKey, collection, canDelete, errorMessage, successMessage) {
      document.getElementById(tableId).addEventListener("click", event => {
        const button = event.target.closest(selector);
        if (!button) return;
        const items = data[collection];
        const index = items.findIndex(item => item.id === button.dataset[dataKey]);
        if (index < 0) return;
        if (canDelete && !canDelete(items[index])) {
          showNotice(errorMessage, "error");
          return;
        }
        const [item] = items.splice(index, 1);
        if (!saveData()) {
          items.splice(index, 0, item);
          return;
        }
        renderAll();
        showNotice(successMessage, "success");
      });
    }

    bindDelete("books-table", "[data-delete-book]", "deleteBook", "books",
      book => book.available === book.quantity,
      "This book has an active loan and cannot be deleted until it is returned.",
      "Book deleted.");
    bindDelete("members-table", "[data-delete-member]", "deleteMember", "members", null, "", "Member deleted.");

    const editBookDialog = document.getElementById("edit-book-dialog");
    const editBookForm = document.getElementById("edit-book-form");
    document.getElementById("books-table").addEventListener("click", event => {
      const button = event.target.closest("[data-edit-book]");
      if (!button) return;
      const book = findBook(button.dataset.editBook);
      if (!book) return;
      editBookForm.elements.bookId.value = book.id;
      editBookForm.elements.author.value = book.author;
      editBookForm.elements.category.value = book.category;
      editBookForm.elements.quantity.value = book.quantity;
      document.getElementById("edit-book-title").textContent = book.title;
      editBookDialog.showModal();
    });

    document.getElementById("cancel-book-edit").addEventListener("click", () => editBookDialog.close());
    editBookForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!editBookForm.reportValidity()) return;
      const book = findBook(editBookForm.elements.bookId.value);
      const author = editBookForm.elements.author.value.trim();
      const category = editBookForm.elements.category.value.trim();
      const quantity = Number(editBookForm.elements.quantity.value);
      if (!book) {
        showNotice("This book could not be found. Refresh the catalog and try again.", "error");
        editBookDialog.close();
        return;
      }
      if (!author || !category || !Number.isSafeInteger(quantity) || quantity < 1) {
        showNotice("Enter a valid author, category, and whole-number quantity greater than zero.", "error");
        return;
      }
      const borrowed = activeLoans().filter(loan => loan.bookId === book.id).length;
      if (quantity < borrowed) {
        showNotice(`At least ${borrowed} copies must remain because they are currently on loan.`, "error");
        return;
      }
      const previous = { author: book.author, category: book.category, quantity: book.quantity, available: book.available };
      book.author = author;
      book.category = category;
      book.quantity = quantity;
      book.available = quantity - borrowed;
      if (!saveData()) {
        Object.assign(book, previous);
        return;
      }
      editBookDialog.close();
      renderAll();
      showNotice("Book details updated.", "success");
    });

    const editMemberDialog = document.getElementById("edit-member-dialog");
    const editMemberForm = document.getElementById("edit-member-form");
    document.getElementById("members-table").addEventListener("click", event => {
      const button = event.target.closest("[data-edit-member]");
      if (!button) return;
      const member = findMember(button.dataset.editMember);
      if (!member) return;
      editMemberForm.elements.memberId.value = member.id;
      editMemberForm.elements.name.value = member.name;
      editMemberForm.elements.collegeId.value = member.collegeId ?? "";
      editMemberForm.elements.phone.value = member.phone;
      document.getElementById("edit-member-heading-name").textContent = member.name;
      editMemberDialog.showModal();
    });

    document.getElementById("cancel-member-edit").addEventListener("click", () => editMemberDialog.close());
    editMemberForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!editMemberForm.reportValidity()) return;
      const member = findMember(editMemberForm.elements.memberId.value);
      const name = editMemberForm.elements.name.value.trim();
      const collegeId = editMemberForm.elements.collegeId.value.trim();
      const phone = editMemberForm.elements.phone.value.trim();
      if (!member) {
        showNotice("This member could not be found. Refresh the directory and try again.", "error");
        editMemberDialog.close();
        return;
      }
      if (!name || !collegeId || !phone) {
        showNotice("Name, college ID, and phone cannot be empty.", "error");
        return;
      }
      if (collegeIdAlreadyExists(collegeId, member.id)) {
        showNotice("A member with this college ID already exists.", "error");
        return;
      }
      const previous = { name: member.name, collegeId: member.collegeId, phone: member.phone };
      Object.assign(member, { name, collegeId, phone });
      if (!saveData()) {
        Object.assign(member, previous);
        return;
      }
      editMemberDialog.close();
      renderAll();
      showNotice("Member details updated.", "success");
    });

    const borrowDateInput = document.getElementById("borrow-date");
    const dueDateInput = document.getElementById("due-date");
    borrowDateInput.value = localDateString(new Date());
    dueDateInput.value = addDays(borrowDateInput.value, 14);
    borrowDateInput.addEventListener("input", () => {
      dueDateInput.value = borrowDateInput.value ? addDays(borrowDateInput.value, 14) : "";
    });

    document.getElementById("borrow-form").addEventListener("submit", event => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      const book = findBook(form.elements.bookId.value);
      const member = findMember(form.elements.memberId.value);
      const borrowDate = form.elements.borrowDate.value;
      if (!book || !member) {
        showNotice("Choose a valid member and book.", "error");
        return;
      }
      if (book.available < 1) {
        showNotice("No copies of this book are currently available.", "error");
        renderBorrowOptions();
        return;
      }
      if (borrowDate > localDateString(new Date())) {
        showNotice("Borrow date cannot be in the future.", "error");
        return;
      }
      book.available -= 1;
      data.loans.push({
        id: createId(),
        bookId: book.id,
        memberId: member.id,
        borrowDate,
        dueDate: addDays(borrowDate, 14),
        returnedAt: null
      });
      if (!saveData()) {
        book.available += 1;
        data.loans.pop();
        return;
      }
      form.reset();
      borrowDateInput.value = localDateString(new Date());
      dueDateInput.value = addDays(borrowDateInput.value, 14);
      renderAll();
      showNotice("Book borrowed. It is due in 14 days.", "success");
    });

    document.getElementById("loans-table").addEventListener("click", event => {
      const button = event.target.closest("[data-return-loan]");
      if (!button) return;
      const loan = data.loans.find(item => item.id === button.dataset.returnLoan && !item.returnedAt);
      if (!loan) return;
      const book = findBook(loan.bookId);
      loan.returnedAt = localDateString(new Date());
      if (book) book.available += 1;
      if (!saveData()) {
        loan.returnedAt = null;
        if (book) book.available -= 1;
        return;
      }
      renderAll();
      showNotice("Book returned. Its available quantity has been updated.", "success");
    });

    loadData();
    renderAll();
