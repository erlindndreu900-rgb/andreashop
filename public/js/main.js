// ==================== FUNKSIONI I NJOFTIMIT (TOAST) ====================
function showToast(message, type) {
    var existingToast = document.querySelector('.toast-notification');
    if (existingToast) existingToast.remove();

    var toast = document.createElement('div');
    toast.className = 'toast-notification ' + (type === 'success' ? 'success' : 'error');
    toast.innerHTML = '<span class="toast-icon">' + (type === 'success' ? '✅' : '❌') + '</span>' +
                      '<span class="toast-message">' + message + '</span>';
    document.body.appendChild(toast);

    setTimeout(function() {
        toast.classList.add('fade-out');
        setTimeout(function() {
            toast.remove();
        }, 300);
    }, 3000);
}

// ==================== MENAXHIMI I MODALIT ====================
function openModal(modalId) {
    var modal = document.getElementById(modalId);
    if (modal) modal.style.display = 'block';
}

function closeModal(modalId) {
    var modal = document.getElementById(modalId);
    if (modal) modal.style.display = 'none';
}

window.onclick = function(event) {
    var modals = document.querySelectorAll('.modal');
    for (var i = 0; i < modals.length; i++) {
        if (event.target === modals[i]) {
            modals[i].style.display = 'none';
        }
    }
};

// ==================== NAVIGIMI SIPAS GJINISË DHE KATEGORIVE ====================
document.addEventListener('DOMContentLoaded', function() {
    // Kartat e gjinisë (faqja kryesore)
    var genderCards = document.querySelectorAll('.category-card[data-gender]');
    for (var i = 0; i < genderCards.length; i++) {
        genderCards[i].addEventListener('click', function() {
            var gender = this.getAttribute('data-gender');
            if (gender) {
                window.location.href = '/shop?gender=' + encodeURIComponent(gender);
            }
        });
    }

    // Kartat e kategorive (faqja e dyqanit)
    var categoryCards = document.querySelectorAll('.category-card[data-category]');
    if (categoryCards.length) {
        var urlParams = new URLSearchParams(window.location.search);
        var currentGender = urlParams.get('gender') || 'all';

        for (var j = 0; j < categoryCards.length; j++) {
            categoryCards[j].addEventListener('click', function() {
                var category = this.getAttribute('data-category');
                if (category) {
                    window.location.href = '/shop?gender=' + encodeURIComponent(currentGender) +
                                          '&category=' + encodeURIComponent(category);
                }
            });
        }
    }

    // Modal i vjetër (për pajtueshmëri)
    var orderButton = document.getElementById('orderButton');
    if (orderButton) {
        orderButton.addEventListener('click', function() { openModal('orderModal'); });
    }
    var closeModalBtn = document.getElementById('closeModalBtn');
    if (closeModalBtn) {
        closeModalBtn.addEventListener('click', function() { closeModal('orderModal'); });
    }
})